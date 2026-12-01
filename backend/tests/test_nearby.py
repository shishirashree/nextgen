"""P14: nearby buyers (matching in reverse), alerts for both roles, company profiles, savings figures."""
from decimal import Decimal

from sqlalchemy import select

from app.models import Alert, Company, Deal, DealStatus, Rating, User
from app.services import cost
from app.services.public_profiles import import_public_profiles
from app.services.matching import Scored, score_listing
from tests.test_deals import open_enquiry
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, make_listing, make_requirement, move
from tests.test_public_profiles import GOOD, csv_lines
from tests.test_requirements import need

BUYER_AT = (12.3502, 76.6110)  # signup location in tests


def company_of(db, email: str) -> int:
    return db.scalar(select(User.company_id).where(User.email == email))


# --- Savings math ---------------------------------------------------------------


def test_raw_material_saving():
    s = cost.raw_material_saving(Decimal("900"), Decimal("620.50"), Decimal("250"))
    assert s is not None and (s.per_tonne, s.per_month) == (Decimal("279.50"), Decimal("69875.00"))
    dearer = cost.raw_material_saving(Decimal("500"), Decimal("620.50"), Decimal("10"))
    assert dearer is not None and dearer.per_month == Decimal("-1205.00")  # costs more than today
    assert cost.raw_material_saving(None, Decimal("620"), Decimal("10")) is None  # buyer gave no figure
    assert cost.raw_material_saving(Decimal("900"), None, Decimal("10")) is None  # "Price on request"


def test_disposal_avoided_and_tonnes_taken():
    assert cost.tonnes_taken(Decimal("400"), Decimal("250")) == Decimal("250")
    assert cost.tonnes_taken(Decimal("100"), Decimal("250")) == Decimal("100")
    assert cost.tonnes_taken(None, Decimal("250")) == Decimal("250")
    d = cost.disposal_avoided(Decimal("350"), Decimal("250"))
    assert d is not None and (d.tonnes_per_month, d.per_month) == (Decimal("250"), Decimal("87500.00"))
    assert cost.disposal_avoided(None, Decimal("250")) is None


def test_match_cost_carries_saving_only_with_current_price():
    without = cost.match_cost(Decimal("500"), Decimal("10"), Decimal("2"), Decimal("100"))
    assert without.saving is None
    with_price = cost.match_cost(Decimal("500"), Decimal("10"), Decimal("2"), Decimal("100"), Decimal("600"))
    assert with_price.saving is not None and with_price.saving.per_month == Decimal("8000.00")


# --- Reasons worded for the supplier ---------------------------------------------


def test_same_score_but_reasons_worded_for_supplier():
    listing = make_listing(quantity="600", hazardous=True)
    for_buyer = score_listing(make_requirement(), listing, Decimal(30), buyer_spcb_authorised=False)
    for_supplier = score_listing(make_requirement(), listing, Decimal(30), buyer_spcb_authorised=False, audience="supplier")
    assert isinstance(for_buyer, Scored) and isinstance(for_supplier, Scored)
    assert for_buyer.score == for_supplier.score and for_buyer.breakdown == for_supplier.breakdown
    texts = [r.text for r in for_supplier.reasons]
    assert texts[0] == "Hazardous material: this buyer is not marked as SPCB-authorised, so a deal can't be agreed until they are"
    assert "Quantity 600 t/month covers the buyer's full need of 500 t/month" in texts
    assert texts[-1] == "You have no ratings yet — neutral trust score"
    rated = score_listing(make_requirement(), make_listing(trust=4.0), Decimal(30), True, audience="supplier")
    assert isinstance(rated, Scored) and rated.reasons[-1].text == "Your trust score 4.0 / 5"


# --- Nearby buyers endpoint -----------------------------------------------------


def test_nearby_buyers_lists_matching_open_requirements(client, db, no_osrm):
    supplier = signup(client, "supplier", "n1-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    assert client.get("/supplier/nearby-buyers", headers=supplier).json()["buyers"] == []  # no active listing yet

    good = client.post("/listings", json=fly_ash_listing(sfid), headers=supplier).json()["id"]
    weak = client.post("/listings", json=fly_ash_listing(sfid, material_name="Pond ash", quantity_tonnes_per_month="10"), headers=supplier).json()["id"]
    client.post("/listings", json=fly_ash_listing(sfid, material_name="GGBS", category="Slag"), headers=supplier)  # unrelated

    near = signup(client, "buyer", "n1-b1@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, near)), headers=near).json()["id"]
    # Within this buyer's own 300 km, but beyond the 150 km nearby radius.
    far = signup(client, "buyer", "n1-b2@example.com")
    far_fid = facility_id(client, far)
    move(db, far_fid, BUYER_AT[0] + 1.6, BUYER_AT[1])
    client.post("/requirements", json=need(far_fid, max_distance_km="300"), headers=far)
    # Near, but outside the buyer's own maximum distance.
    picky = signup(client, "buyer", "n1-b3@example.com")
    client.post("/requirements", json=need(facility_id(client, picky), max_distance_km="2"), headers=picky)
    # Near, but a required range is explicitly failed.
    strict = signup(client, "buyer", "n1-b4@example.com")
    client.post("/requirements", json=need(facility_id(client, strict), spec={"moisture_pct": {"max": 5}}), headers=strict)
    # Closed requirements are not demand.
    closed = signup(client, "buyer", "n1-b5@example.com")
    closed_id = client.post("/requirements", json=need(facility_id(client, closed)), headers=closed).json()["id"]
    client.patch(f"/requirements/{closed_id}/status", json={"status": "closed"}, headers=closed)

    out = client.get("/supplier/nearby-buyers", headers=supplier).json()
    assert out["radius_km"] == 150 and out["active_listings"] == 3 and out["disposal_cost_per_tonne"] is None
    assert [f["id"] for f in out["facilities"]] == [sfid]
    assert [b["requirement_id"] for b in out["buyers"]] == [rid]  # one entry per requirement
    b = out["buyers"][0]
    assert b["listing_id"] == good and b["listing_id"] != weak  # the supplier's best-fitting listing
    assert b["company_id"] == company_of(db, "n1-b1@example.com") and b["material_wanted"] == "Fly ash"
    assert Decimal(b["quantity_tonnes_per_month"]) == Decimal("250") and b["score"] >= 60
    texts = [r["text"] for r in b["reasons"]]
    assert texts[0] == "Same material: Fly ash" and "Moisture 8% ≤ 10% max" in texts
    assert "Quantity 400 t/month covers the buyer's full need of 250 t/month" in texts
    assert b["disposal_avoided"] is None and b["enquiry_id"] is None

    with_cost = client.get("/supplier/nearby-buyers?disposal_cost=300", headers=supplier).json()
    avoided = with_cost["buyers"][0]["disposal_avoided"]
    assert Decimal(with_cost["disposal_cost_per_tonne"]) == 300
    assert Decimal(avoided["tonnes_per_month"]) == 250 and Decimal(avoided["per_month"]) == Decimal("75000.00")
    assert client.get("/supplier/nearby-buyers?disposal_cost=-1", headers=supplier).status_code == 422
    assert client.get("/supplier/nearby-buyers", headers=near).status_code == 403


def test_nearby_buyer_links_existing_deal_room(client, db, no_osrm):
    _, supplier, enquiry = open_enquiry(client, db, "n2")
    buyers = client.get("/supplier/nearby-buyers", headers=supplier).json()["buyers"]
    assert buyers[0]["enquiry_id"] == enquiry


# --- Alerts -----------------------------------------------------------------------


def test_new_requirement_alerts_nearby_suppliers(client, db, no_osrm):
    supplier = signup(client, "supplier", "a1-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    listing = client.post("/listings", json=fly_ash_listing(sfid), headers=supplier).json()["id"]
    draft = client.post("/listings", json=fly_ash_listing(sfid, status="draft"), headers=supplier).json()["id"]
    supplier_user = db.scalar(select(User.id).where(User.email == "a1-s@example.com"))

    buyer = signup(client, "buyer", "a1-b@example.com")
    bfid = facility_id(client, buyer)
    rid = client.post("/requirements", json=need(bfid), headers=buyer).json()["id"]

    def alerts():
        return [(a.user_id, a.listing_id) for a in db.scalars(select(Alert).where(Alert.requirement_id == rid))]

    assert alerts() == [(supplier_user, listing)]  # active listing only, not the draft
    assert draft not in [l for _, l in alerts()]
    client.put(f"/requirements/{rid}", json={**need(bfid), "status": "open"}, headers=buyer)
    assert len(alerts()) == 1  # no duplicates

    weak = signup(client, "buyer", "a1-b2@example.com")
    weak_id = client.post("/requirements", json=need(facility_id(client, weak), material_name="Pond ash", quantity_tonnes_per_month="100000", spec={"CaO_pct": {"min": 1}}), headers=weak).json()["id"]
    assert client.get("/supplier/nearby-buyers", headers=supplier).json()["buyers"][-1]["requirement_id"] == weak_id
    assert db.scalars(select(Alert).where(Alert.requirement_id == weak_id)).all() == []  # shown, but below 60: no alert


def test_alerts_endpoints_for_both_roles(client, db, no_osrm):
    buyer = signup(client, "buyer", "a2-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    supplier = signup(client, "supplier", "a2-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    assert client.get("/alerts", headers=supplier).json() == {"unseen": 0, "alerts": []}
    listing = client.post("/listings", json=fly_ash_listing(sfid), headers=supplier).json()["id"]  # alerts the buyer

    b = client.get("/alerts", headers=buyer).json()
    assert b["unseen"] == 1
    alert = b["alerts"][0]
    assert alert["title"] == "New match for Fly ash" and alert["seen"] is False
    assert alert["detail"].startswith("Supplier Test Pvt Ltd lists Fly ash, ") and alert["detail"].endswith(" km away")
    assert alert["link"] == f"/buyer/requirements/{rid}/matches"

    # A second requirement after the listing alerts the supplier.
    rid2 = client.post("/requirements", json=need(facility_id(client, buyer), material_name="PFA"), headers=buyer).json()["id"]
    s = client.get("/alerts", headers=supplier).json()
    assert s["unseen"] == 1
    assert s["alerts"][0]["title"] == "New nearby buyer for Fly ash"
    assert s["alerts"][0]["detail"].startswith("Buyer Test Pvt Ltd needs PFA, ") and s["alerts"][0]["link"] == "/supplier?tab=nearby"

    # Someone else's alert is not found; your own can be marked seen.
    assert client.post(f"/alerts/{alert['id']}/seen", headers=supplier).status_code == 404
    assert client.post(f"/alerts/{alert['id']}/seen", headers=buyer).status_code == 204
    b = client.get("/alerts", headers=buyer).json()
    assert b["unseen"] == 0 and b["alerts"][0]["seen"] is True
    assert client.post("/alerts/seen", headers=supplier).json() == {"marked": 1}
    assert client.get("/alerts", headers=supplier).json()["unseen"] == 0

    # Alerts about a closed listing or requirement are no longer shown.
    client.patch(f"/listings/{listing}/status", json={"status": "closed"}, headers=supplier)
    assert client.get("/alerts", headers=buyer).json()["alerts"] == []
    client.patch(f"/listings/{listing}/status", json={"status": "active"}, headers=supplier)
    client.patch(f"/requirements/{rid2}/status", json={"status": "closed"}, headers=buyer)
    assert client.get("/alerts", headers=supplier).json()["alerts"] == []
    assert client.get("/alerts").status_code == 401


# --- Buyer savings on matches ----------------------------------------------------


def test_matches_show_saving_only_with_current_price(client, db, no_osrm):
    buyer = signup(client, "buyer", "sv-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    supplier = signup(client, "supplier", "sv-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    client.post("/listings", json=fly_ash_listing(sfid, price_per_tonne="500"), headers=supplier)

    plain = client.get(f"/requirements/{rid}/matches", headers=buyer).json()
    assert plain["current_price_per_tonne"] is None and plain["matches"][0]["cost"]["saving"] is None

    out = client.get(f"/requirements/{rid}/matches?current_price=900", headers=buyer).json()
    m = out["matches"][0]
    delivered = Decimal(m["cost"]["delivered_per_tonne"])
    assert Decimal(out["current_price_per_tonne"]) == 900
    assert Decimal(m["cost"]["saving"]["per_tonne"]) == 900 - delivered
    assert Decimal(m["cost"]["saving"]["per_month"]) == (900 - delivered) * 250
    assert client.get(f"/requirements/{rid}/matches?current_price=abc", headers=buyer).status_code == 422


# --- Company profile ------------------------------------------------------------


def test_company_profile_of_claimed_company(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "p1", price="500")
    sfid = facility_id(client, supplier)
    client.post("/listings", json=fly_ash_listing(sfid, material_name="Pond ash", status="draft"), headers=supplier)
    supplier_co, buyer_co = company_of(db, "p1-s@example.com"), company_of(db, "p1-b@example.com")
    db.get(Company, supplier_co).claimed = True
    deal = Deal(enquiry_id=enquiry, summary={}, status=DealStatus.completed)
    db.add(deal)
    db.flush()
    db.add(Rating(deal_id=deal.id, from_company_id=buyer_co, to_company_id=supplier_co, quality=5, timeliness=4, communication=3, comment="On time"))
    db.commit()

    p = client.get(f"/companies/{supplier_co}", headers=buyer).json()
    assert p["company"]["name"] == "Supplier Test Pvt Ltd" and p["company"]["claimed"] is True
    assert [l["material_name"] for l in p["listings"]] == ["Fly ash"]  # active only, never drafts
    assert p["listings"][0]["status"] == "active" and Decimal(p["listings"][0]["price_per_tonne"]) == 500
    assert p["facilities"][0]["address"] is None  # addresses are shown for public records only
    assert p["rating_summary"] == {"count": 1, "quality": 5.0, "timeliness": 4.0, "communication": 3.0}
    assert p["ratings"][0]["comment"] == "On time" and "from_company_id" not in p["ratings"][0]
    assert p["sources"] == [] and p["open_requirements"] == 0

    b = client.get(f"/companies/{buyer_co}", headers=supplier).json()
    assert b["open_requirements"] == 1 and b["listings"] == [] and b["rating_summary"]["count"] == 0
    assert client.get(f"/companies/{supplier_co}").status_code == 401
    assert client.get("/companies/999999", headers=buyer).status_code == 404


def test_company_profile_of_unclaimed_public_company(client, db):
    import_public_profiles(db, csv_lines(GOOD[0]))
    company = db.scalar(select(Company).where(Company.name == "Test Foundry A"))
    viewer = signup(client, "buyer", "p2-b@example.com")
    p = client.get(f"/companies/{company.id}", headers=viewer).json()
    assert p["company"]["claimed"] is False
    assert [(l["material_name"], l["status"]) for l in p["listings"]] == [("Used Foundry Sand", "unclaimed_public")]
    listing = p["listings"][0]
    assert listing["price_per_tonne"] is None and listing["composition_notes"] == "SiO2 ~85%"
    assert Decimal(listing["quantity_tonnes_per_month"]) == Decimal("100")
    assert [s["source_url"] for s in p["sources"]] == ["https://example.org/brsr-2025.pdf"]
    assert p["facilities"][0]["address"] == "Plot 1 Test Area"

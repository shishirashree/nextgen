"""P18: reuse ideas, local resources, symbiosis map, combined suppliers, small producers.
Rows, companies and quantities here are test inputs only, never seed data."""
import json
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import Company, Enquiry, Facility, Listing, ListingStatus, Material, ReusePathway
from app.schemas.common import GeoPoint
from app.schemas.matching import Cost, Match, Route, ScoreBreakdown, SpecFit
from app.services import llm, reuse
from app.services.matching import allocate, best_combination, weighted_delivered
from app.services.reuse import CSV_COLUMNS, clean_explanation, import_pathways
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, move
from tests.test_requirements import need

HEADER = ",".join(CSV_COLUMNS)
BUYER_AT = (12.3502, 76.6110)  # signup_body location


def lines(*rows: str) -> list[str]:
    return [HEADER + "\n", *(r + "\n" for r in rows)]


def company_at(db, name: str, industry: str | None, lat: float, lng: float, claimed: bool = False) -> Company:
    c = Company(name=name, industry=industry, claimed=claimed)
    db.add(c)
    db.flush()
    db.add(Facility(company_id=c.id, name=f"{name} plant", location=GeoPoint(lat=lat, lng=lng).to_wkb()))
    db.commit()
    return c


# --- Reuse pathways ----------------------------------------------------------------


def test_repo_pathways_csv_is_header_only():
    rows = (Path(__file__).resolve().parents[2] / "data" / "reuse_pathways.csv").read_text().splitlines()
    assert rows == [HEADER]


def test_pathway_without_reference_is_skipped(db):
    report = import_pathways(
        db,
        lines(
            "Coal combustion residue,Brick making,Brick kiln,https://example.org/ref.pdf,",
            "Coal combustion residue,Cement blending,Cement,,no reference",  # no reference_url
            "Coal combustion residue,Road fill,Road construction,www.example.org,",  # not http(s)
        ),
    )
    assert (report.rows, report.imported) == (3, 1)
    assert [line for line, _ in report.skipped] == [3, 4]
    assert "reference_url is required" in report.skipped[0][1]
    again = import_pathways(db, lines("coal combustion residue,brick making,brick kiln,https://example.org/ref.pdf,"))
    assert (again.imported, again.duplicates) == (0, 1)
    assert db.scalar(select(ReusePathway.use_case)) == "Brick making"


def test_clean_explanation_keeps_only_row_facts():
    row = "Coal combustion residue Brick making Brick kiln Used up to 20% in trials"
    assert clean_explanation("Fly ash can go into bricks.\nAsk a kiln about their trials.", row) is not None
    assert clean_explanation("Used up to 20% in trials.\nCheck with the kiln.", row) is not None
    assert clean_explanation("Use 35% fly ash.\nCheck with the kiln.", row) is None  # 35 is not in the row
    assert clean_explanation("Mix in a 1:3 ratio.\nCheck.", row) is None  # recipe
    assert clean_explanation("It is safe and will work.\nCheck.", row) is None  # verdict
    assert clean_explanation("One.\nTwo.\nThree.", row) is None  # more than 2 lines


@pytest.fixture()
def fake_llm(monkeypatch):
    calls: list[str] = []
    replies: list[str] = []

    def complete(system: str, prompt: str, schema=None) -> str:
        calls.append(prompt)
        return replies.pop(0)

    monkeypatch.setattr(llm, "_complete", complete)
    reuse._cache.clear()
    yield calls, replies
    reuse._cache.clear()


def test_reuse_ideas_radius_and_industry_filter(client, db, fake_llm):
    calls, replies = fake_llm
    supplier = signup(client, "supplier", "ri-s@example.com")
    lid = client.post("/listings", json=fly_ash_listing(facility_id(client, supplier)), headers=supplier).json()["id"]
    import_pathways(db, lines("Coal combustion residue,Brick making,Brick kiln,https://example.org/ref.pdf,Used in trials"))
    pid = db.scalar(select(ReusePathway.id))
    near = company_at(db, "Near Kiln Co", "brick kiln", BUYER_AT[0] + 0.9, BUYER_AT[1])  # ~100 km
    company_at(db, "Far Kiln Co", "Brick kiln", BUYER_AT[0] + 1.8, BUYER_AT[1])  # ~200 km
    company_at(db, "Near Cement Co", "Cement", BUYER_AT[0] + 0.1, BUYER_AT[1])  # wrong industry

    replies.append(json.dumps({"explanations": [{"pathway_id": pid, "text": "Fly ash is used in brick making.\nAsk a kiln about their trials."}]}))
    out = client.get(f"/listings/{lid}/reuse-ideas", headers=supplier).json()
    idea = out["ideas"][0]
    assert out["label"] == "Reuse idea from reference source — needs technical trial."
    assert idea["reference_url"] == "https://example.org/ref.pdf" and idea["explanation"].startswith("Fly ash is used")
    assert [c["name"] for c in idea["companies"]] == ["Near Kiln Co"] and idea["companies"][0]["company_id"] == near.id
    assert 95 < float(idea["companies"][0]["straight_line_km"]) < 105
    assert "Supplier Test" not in calls[0] and "ri-s@example.com" not in calls[0]  # only the CSV row goes to the LLM

    client.get(f"/listings/{lid}/reuse-ideas", headers=supplier)
    assert len(calls) == 1  # cached

    buyer = signup(client, "buyer", "ri-b@example.com")
    assert client.get(f"/listings/{lid}/reuse-ideas", headers=buyer).status_code == 403


def test_reuse_ideas_without_ai_still_show_the_row(client, db, monkeypatch):
    monkeypatch.setattr(llm, "_complete", lambda s, p, schema=None: (_ for _ in ()).throw(llm.LLMError(503, "AI features are not set up.")))
    reuse._cache.clear()
    supplier = signup(client, "supplier", "ri2-s@example.com")
    lid = client.post("/listings", json=fly_ash_listing(facility_id(client, supplier)), headers=supplier).json()["id"]
    import_pathways(db, lines("Coal combustion residue,Brick making,Brick kiln,https://example.org/ref.pdf,"))
    out = client.get(f"/listings/{lid}/reuse-ideas", headers=supplier).json()
    assert out["ideas"][0]["explanation"] is None and "not set up" in out["explanation_unavailable"]


# --- Local resources -----------------------------------------------------------------


def test_local_resources_radius_and_grouping(client, db, no_osrm):
    buyer = signup(client, "buyer", "lr-b@example.com")
    bfid = facility_id(client, buyer)
    supplier = signup(client, "supplier", "lr-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, BUYER_AT[0] + 0.1, BUYER_AT[1])  # ~11 km
    client.post("/listings", json=fly_ash_listing(sfid, quantity_tonnes_per_month="100", price_per_tonne="500"), headers=supplier)
    client.post("/listings", json=fly_ash_listing(sfid, quantity_tonnes_per_month=None, price_per_tonne=None), headers=supplier)
    far = signup(client, "supplier", "lr-far@example.com")
    ffid = facility_id(client, far)
    move(db, ffid, BUYER_AT[0] + 0.6, BUYER_AT[1])  # ~67 km: outside 50 km
    client.post("/listings", json=fly_ash_listing(ffid, quantity_tonnes_per_month="999"), headers=far)

    out = client.get(f"/facilities/{bfid}/local-resources", headers=buyer).json()
    assert out["radius_km"] == 50 and out["listings_considered"] == 2
    group = out["groups"][0]
    assert group["category"] == "Coal combustion residue" and group["materials"] == ["Fly ash"]
    assert Decimal(group["total_tonnes_per_month"]) == 100 and group["quantity_not_provided"] == 1
    assert group["priced_listings"] == 1 and group["road_km_estimated"] is True
    road_km = Decimal(group["nearest_road_km"])
    assert Decimal(group["avg_delivered_per_tonne"]) == (Decimal(500) + road_km * 2).quantize(Decimal("0.01"))

    assert client.get(f"/facilities/{sfid}/local-resources", headers=buyer).status_code == 422  # not your facility
    assert client.get(f"/facilities/{sfid}/local-resources", headers=supplier).status_code == 403


# --- Combined suppliers -----------------------------------------------------------------


def match(listing_id: int, score: int, quantity: str | None, delivered: str | None = "600", *, active=True, pooling=True) -> Match:
    return Match(
        listing_id=listing_id, title="x", material_name="Fly ash", material_category="Ash",
        listing_status=ListingStatus.active if active else ListingStatus.unclaimed_public,
        company_id=listing_id, company_name=f"Co {listing_id}", company_claimed=active, city=None,
        location=GeoPoint(lat=12.3, lng=76.6), is_hazardous=False,
        quantity_tonnes_per_month=None if quantity is None else Decimal(quantity), trust_score=None, score=score,
        breakdown=ScoreBreakdown(material=35, quantity=0, spec=25, distance=5, trust=5), spec_fit=SpecFit(met=0, unknown=0, total=0),
        reasons=[], straight_line_km=Decimal(10), route=Route(road_km=Decimal(13), duration_hours=None, estimated=True),
        cost=Cost(price_per_tonne=None, freight_per_tonne=Decimal(26), delivered_per_tonne=None if delivered is None else Decimal(delivered), monthly_cost=None, saving=None),
        source=None, quote_requested=False, enquiry_id=None, allow_cluster_pooling=pooling, no_lab_report=False,
    )  # fmt: skip


def ids(parts: list[Match] | None) -> list[int] | None:
    return None if parts is None else [m.listing_id for m in parts]


def test_combination_picks_fewest_then_highest_scores():
    need = Decimal(500)
    pool = [match(1, 90, "200"), match(2, 85, "200"), match(3, 80, "350"), match(4, 70, "300")]
    assert ids(best_combination(need, pool)) == [1, 3]  # 2 suppliers beat 3; 1+3 scores more than 3+4 or 2+3
    assert allocate(need, best_combination(need, pool)) == [Decimal(200), Decimal(300)]


def test_combination_max_three_and_none_if_impossible():
    small = [match(i, 90 - i, "100") for i in range(1, 6)]
    assert ids(best_combination(Decimal(300), small)) == [1, 2, 3]
    assert best_combination(Decimal(301), small) is None  # would need 4 suppliers
    assert best_combination(Decimal(150), [match(1, 90, None), match(2, 80, "100")]) is None  # quantity not provided


def test_combination_respects_opt_out_and_needs_active_listings():
    pool = [match(1, 95, "300", pooling=False), match(2, 90, "300", active=False), match(3, 80, "300"), match(4, 70, "300")]
    assert ids(best_combination(Decimal(500), pool)) == [3, 4]


def test_weighted_delivered_cost():
    parts = [match(1, 90, "200", "600"), match(2, 80, "400", "750")]
    assert weighted_delivered(parts, [Decimal(200), Decimal(300)]) == Decimal("690.00")  # (200×600 + 300×750) / 500
    assert weighted_delivered([match(1, 90, "200", None), parts[1]], [Decimal(200), Decimal(300)]) is None


def test_combined_endpoint_and_group_quotes(client, db, osrm_unreachable):
    buyer = signup(client, "buyer", "cb-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer), quantity_tonnes_per_month="500"), headers=buyer).json()["id"]
    listing_ids = []
    for n, qty in enumerate(["300", "250", "100"]):
        s = signup(client, "supplier", f"cb-s{n}@example.com")
        fid = facility_id(client, s)
        move(db, fid, 12.30 + n / 100, 76.65)
        listing_ids.append(client.post("/listings", json=fly_ash_listing(fid, quantity_tonnes_per_month=qty, price_per_tonne="500"), headers=s).json()["id"])

    out = client.get(f"/requirements/{rid}/combined", headers=buyer).json()
    combined = out["combined"]
    assert out["single_supplier_covers"] is False and combined["warning"].startswith("Quality may vary")
    assert [p["listing_id"] for p in combined["parts"]] == listing_ids[:2]
    assert [Decimal(p["tonnes_allocated"]) for p in combined["parts"]] == [300, 200]
    assert Decimal(combined["total_tonnes_per_month"]) == 500

    r = client.post("/enquiries/group", json={"requirement_id": rid, "listing_ids": listing_ids[:2]}, headers=buyer)
    assert r.status_code == 201
    group = r.json()
    assert len(group["enquiries"]) == 2 and {e["group_id"] for e in group["enquiries"]} == {group["group_id"]}
    assert len(db.scalars(select(Enquiry).where(Enquiry.group_id == group["group_id"])).all()) == 2
    assert client.post("/enquiries/group", json={"requirement_id": rid, "listing_ids": [listing_ids[0]] * 2}, headers=buyer).status_code == 422

    # A single supplier that covers the need → no combined option.
    s = signup(client, "supplier", "cb-big@example.com")
    client.post("/listings", json=fly_ash_listing(facility_id(client, s), quantity_tonnes_per_month="600"), headers=s)
    out = client.get(f"/requirements/{rid}/combined", headers=buyer).json()
    assert out["single_supplier_covers"] is True and out["combined"] is None


def test_group_quotes_all_or_nothing(client, db, no_osrm):
    buyer = signup(client, "buyer", "cg-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    s = signup(client, "supplier", "cg-s@example.com")
    good = client.post("/listings", json=fly_ash_listing(facility_id(client, s)), headers=s).json()["id"]
    draft = client.post("/listings", json=fly_ash_listing(facility_id(client, s), status="draft"), headers=s).json()["id"]
    assert client.post("/enquiries/group", json={"requirement_id": rid, "listing_ids": [good, draft]}, headers=buyer).status_code == 404
    assert db.scalar(select(Enquiry.id).where(Enquiry.listing_id == good)) is None


# --- Symbiosis map ---------------------------------------------------------------------


def test_symbiosis_map_shows_only_own_flows(client, db, no_osrm):
    buyer = signup(client, "buyer", "sm-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    supplier = signup(client, "supplier", "sm-s@example.com")
    lid = client.post("/listings", json=fly_ash_listing(facility_id(client, supplier)), headers=supplier).json()["id"]
    eid = client.post("/enquiries", json={"listing_id": lid, "requirement_id": rid}, headers=buyer).json()["id"]
    client.post(f"/enquiries/{eid}/quotes", json={"price_per_tonne": "500", "quantity_tonnes": "120", "freight_by": "buyer", "valid_until": "2099-01-01"}, headers=supplier)

    for who in (buyer, supplier):
        out = client.get("/symbiosis-map", headers=who).json()
        assert [f["enquiry_id"] for f in out["flows"]] == [eid]
        flow = out["flows"][0]
        assert flow["stage"] == "discussion" and Decimal(flow["tonnes"]) == 120 and flow["tonnes_basis"] == "quote"
        assert Decimal(out["totals"]["discussion"]) == 120 and out["totals"]["without_quantity"] == 0

    outsider = signup(client, "buyer", "sm-x@example.com")
    assert client.get("/symbiosis-map", headers=outsider).json()["flows"] == []


# --- Small producers ---------------------------------------------------------------------


def micro_signup(client, email: str) -> dict[str, str]:
    from tests.test_auth import signup_body

    r = client.post("/auth/signup", json={**signup_body("supplier", email), "company_name": "Test Farmer Group", "producer_scale": "micro_rural"})
    assert r.status_code == 201, r.text
    client.cookies.clear()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_micro_rural_listing_saves_without_sds(client, db, uploads_dir):
    farmer = micro_signup(client, "farm@example.com")
    assert client.get("/auth/me", headers=farmer).json()["company"]["producer_scale"] == "micro_rural"
    body = {"material": "rice_husk", "tonnes_per_month": "12.5", "available_months": [11, 10, 12, 10], "pickup": {"lat": 12.36, "lng": 76.62}}
    r = client.post("/listings/simple", json=body, headers=farmer)
    assert r.status_code == 201, r.text
    listing = r.json()
    assert listing["material_name"] == "Rice husk" and listing["material_category"] == "Agricultural residue"
    assert listing["status"] == "active" and listing["has_document"] is False and listing["no_lab_report"] is True
    assert listing["available_months"] == [10, 11, 12] and listing["price_per_tonne"] is None
    assert listing["facility_name"] == "Pickup point – Rice husk"

    # Same pickup point again → same facility; "other" needs a name.
    again = client.post("/listings/simple", json={**body, "material": "other", "other_name": "Maize cobs"}, headers=farmer).json()
    assert again["facility_id"] == listing["facility_id"] and again["material_name"] == "Maize cobs"
    assert client.post("/listings/simple", json={**body, "material": "other"}, headers=farmer).status_code == 422
    assert client.post("/listings/simple", json={**body, "available_months": [13]}, headers=farmer).status_code == 422

    photo = client.post(f"/listings/{listing['id']}/photo", files={"file": ("husk.jpg", b"\xff\xd8\xff fake jpeg bytes", "image/jpeg")}, headers=farmer)
    assert photo.status_code == 200 and photo.json()["has_photo"] is True
    assert client.get(f"/listings/{listing['id']}/photo", headers=farmer).status_code == 200
    bad = client.post(f"/listings/{listing['id']}/photo", files={"file": ("x.pdf", b"%PDF", "application/pdf")}, headers=farmer)
    assert bad.status_code == 415

    buyer = signup(client, "buyer", "farm-b@example.com")
    assert client.post("/listings/simple", json=body, headers=buyer).status_code == 403
    mat = db.scalar(select(Material).where(Material.name == "Rice husk"))
    assert db.scalar(select(Listing.document_path).where(Listing.material_id == mat.id)) is None


def test_small_producer_signup_is_supplier_only(client):
    from tests.test_auth import signup_body

    r = client.post("/auth/signup", json={**signup_body("buyer", "mb@example.com"), "producer_scale": "micro_rural"})
    assert r.status_code == 422

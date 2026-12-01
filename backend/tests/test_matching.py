"""Matching (P8), routing and cost (P9), quote requests (P10)."""
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.models import Alert, Company, Facility, Listing, ListingStatus, Material, Requirement, User
from app.schemas.common import GeoPoint
from app.services import cost, routing
from app.services.matching import Failed, Scored, check_spec, score_listing, spec_label
from tests.test_listings import facility_id, manual_body, signup
from tests.test_requirements import need

FLY_ASH = {"name": "Fly ash", "category": "Coal combustion residue", "aliases": ["PFA", "Pulverised fuel ash"]}


def make_listing(*, material=FLY_ASH, quantity="400", properties=None, composition=None, hazardous=False, trust=None) -> Listing:
    return Listing(
        material=Material(**material),
        title=material["name"],
        quantity_tonnes_per_month=None if quantity is None else Decimal(quantity),
        properties=properties if properties is not None else {"moisture_pct": 8},
        composition=composition if composition is not None else {"components": [{"component": "SiO2", "percent_min": 55, "percent_max": 60}]},
        is_hazardous=hazardous,
        facility=Facility(name="Works", company=Company(name="Supplier", trust_score=trust)),
    )


def make_requirement(*, name="fly ash", category="Coal combustion residue", spec=None) -> Requirement:
    return Requirement(
        material_name=name,
        category=category,
        quantity_tonnes_per_month=Decimal(500),
        max_distance_km=Decimal(150),
        spec=spec if spec is not None else {"moisture_pct": {"max": 10}, "SiO2_pct": {"min": 35}},
    )


def texts(result: Scored) -> list[str]:
    return [r.text for r in result.reasons]


# --- Scoring rules ------------------------------------------------------------


def test_exact_material_all_specs_met():
    result = score_listing(make_requirement(), make_listing(), Decimal(30), buyer_spcb_authorised=False)
    assert isinstance(result, Scored)
    b = result.breakdown
    assert (b.material, b.quantity, b.spec, b.distance, b.trust) == (35, 16, 25, 8, 5)
    assert result.score == 89
    assert texts(result) == [
        "Same material: Fly ash",
        "Quantity 400 t/month covers 80% of need",
        "Moisture 8% ≤ 10% max",
        "SiO2 55–60% ≥ 35% min",
        "30 km away in a straight line",
        "No ratings yet — neutral trust score",
    ]
    assert (result.spec_fit.met, result.spec_fit.unknown, result.spec_fit.total) == (2, 0, 2)


def test_alias_and_category_are_partial_material_matches():
    alias = score_listing(make_requirement(name="pfa"), make_listing(), Decimal(0), True)
    assert isinstance(alias, Scored) and alias.breakdown.material == 20
    assert texts(alias)[0] == "Listed as Fly ash, also known as pfa"

    slag = {"name": "Pond ash", "category": "Coal combustion residue", "aliases": []}
    category = score_listing(make_requirement(), make_listing(material=slag), Decimal(0), True)
    assert isinstance(category, Scored) and category.breakdown.material == 20
    assert texts(category)[0] == "Same category: Coal combustion residue"

    other = {"name": "GGBS", "category": "Slag", "aliases": []}
    assert score_listing(make_requirement(), make_listing(material=other), Decimal(0), True) is None


def test_unknown_spec_gets_half_points_and_a_verify_reason():
    listing = make_listing(composition={}, quantity=None, trust=4.0)
    result = score_listing(make_requirement(), listing, Decimal(150), True)
    assert isinstance(result, Scored)
    assert "SiO2 not provided — verify" in texts(result)
    assert "Quantity not provided — verify" in texts(result)
    assert "Trust score 4.0 / 5" in texts(result)
    # spec: 1 met + 1 unknown → 25 × 1.5/2 = 18.75 → 19; quantity unknown 0; at the max distance 0; trust 4/5 → 8
    assert (result.breakdown.spec, result.breakdown.quantity, result.breakdown.distance, result.breakdown.trust) == (19, 0, 0, 8)
    assert (result.spec_fit.met, result.spec_fit.unknown) == (1, 1)


def test_failed_spec_excludes_with_reason():
    result = score_listing(make_requirement(), make_listing(properties={"moisture_pct": 12}), Decimal(10), True)
    assert result == Failed(reason="Moisture 12% is above the 10% maximum")
    low = score_listing(make_requirement(spec={"SiO2_pct": {"min": 65}}), make_listing(), Decimal(10), True)
    assert low == Failed(reason="SiO2 55–60% is below the 65% minimum")


def test_hazardous_listing_warns_unauthorised_buyer_only():
    warned = score_listing(make_requirement(), make_listing(hazardous=True), Decimal(10), buyer_spcb_authorised=False)
    assert isinstance(warned, Scored) and warned.reasons[0].kind == "warning"
    assert "SPCB-authorised" in warned.reasons[0].text
    ok = score_listing(make_requirement(), make_listing(hazardous=True), Decimal(10), buyer_spcb_authorised=True)
    assert isinstance(ok, Scored) and all(r.kind != "warning" for r in ok.reasons)
    assert warned.score == ok.score  # a warning, not a penalty


def test_no_spec_gets_full_spec_points_and_full_quantity_reason():
    result = score_listing(make_requirement(spec={}), make_listing(quantity="800"), Decimal(0), True)
    assert isinstance(result, Scored) and result.breakdown.spec == 25 and result.breakdown.quantity == 20
    assert "Quantity 800 t/month covers your full need of 500 t/month" in texts(result)


@pytest.mark.parametrize(
    ("key", "required", "have", "expected"),
    [
        ("ph", {"min": 6, "max": 8}, (7.5, 7.5), ("met", "Ph 7.5 within 6–8")),
        ("CaO_pct", {"max": 40}, (35, 42), ("unknown", "CaO 35–42% is partly outside the required range — verify")),
        ("LOI_pct", {"max": 5}, None, ("unknown", "LOI not provided — verify")),
    ],
)
def test_check_spec(key, required, have, expected):
    assert check_spec(key, required, have) == expected


def test_spec_label():
    assert spec_label("moisture_pct") == ("Moisture", "%")
    assert spec_label("particle_size_mm") == ("Particle size mm", "")
    assert spec_label("Fe2O3_pct") == ("Fe2O3", "%")


# --- Cost ---------------------------------------------------------------------


def test_cost_math():
    c = cost.match_cost(Decimal("300"), Decimal("42.5"), Decimal("5"), Decimal("500"))
    assert c.freight_per_tonne == Decimal("212.50")
    assert c.delivered_per_tonne == Decimal("512.50")
    assert c.monthly_cost == Decimal("256250.00")


def test_cost_with_no_price_still_shows_freight():
    c = cost.match_cost(None, Decimal("10"), Decimal("4"), Decimal("100"))
    assert c.price_per_tonne is None and c.freight_per_tonne == Decimal("40.00")
    assert c.delivered_per_tonne is None and c.monthly_cost is None


# --- Routing ------------------------------------------------------------------

BUYER = GeoPoint(lat=12.3502, lng=76.6110)
A, B = GeoPoint(lat=12.30, lng=76.65), GeoPoint(lat=12.97, lng=77.59)


@pytest.fixture()
def fresh_cache():
    routing._cache.clear()
    yield
    routing._cache.clear()


def test_osrm_table_parsed_and_cached(monkeypatch, fresh_cache):
    calls = []

    def fake(origin, dests):
        calls.append(len(dests))
        return {"code": "Ok", "distances": [[0, 9500.0, 150000.0]], "durations": [[0, 900.0, 10800.0]]}

    monkeypatch.setattr(routing, "_fetch_table", fake)
    first = routing.road_routes(BUYER, [A, B], [Decimal(7), Decimal(125)])
    assert [(r.road_km, r.duration_hours, r.estimated) for r in first] == [
        (Decimal("9.5"), Decimal("0.25"), False),
        (Decimal("150.0"), Decimal("3.00"), False),
    ]
    assert routing.road_routes(BUYER, [A, B], [Decimal(7), Decimal(125)]) == first
    assert calls == [2]  # second call served from the cache


def test_routing_falls_back_to_straight_line(monkeypatch, fresh_cache):
    def down(origin, dests):
        raise TimeoutError("timed out")

    monkeypatch.setattr(routing, "_fetch_table", down)
    [route] = routing.road_routes(BUYER, [A], [Decimal(10)])
    assert route.road_km == Decimal("13.0") and route.duration_hours is None and route.estimated

    # OSRM answers but finds no road for one destination: only that one is estimated, and it isn't cached.
    monkeypatch.setattr(routing, "_fetch_table", lambda o, d: {"code": "Ok", "distances": [[0, None, 1000.0]], "durations": [[0, None, 60.0]]})
    no_road, found = routing.road_routes(BUYER, [A, B], [Decimal(10), Decimal(1)])
    assert no_road.estimated and not found.estimated and found.road_km == Decimal("1.0")
    assert list(routing._cache) == [routing._key(BUYER, B)]


# --- API ----------------------------------------------------------------------


@pytest.fixture()
def no_osrm(monkeypatch, fresh_cache):
    def down(origin, dests):
        raise OSError("routing service unreachable")

    monkeypatch.setattr(routing, "_fetch_table", down)
    monkeypatch.setattr(get_settings(), "freight_rate_per_tonne_km", 2.0)


def move(db, fid: int, lat: float, lng: float) -> None:
    db.get(Facility, fid).location = GeoPoint(lat=lat, lng=lng).to_wkb()
    db.commit()


def fly_ash_listing(fid: int, **overrides) -> dict:
    body = manual_body(
        fid,
        material_name="Fly ash",
        category="Coal combustion residue",
        composition=[{"component": "SiO2", "cas_no": None, "percent_min": 55, "percent_max": 60}],
        properties={"moisture_pct": 8},
        status="active",
    )
    body.update(overrides)
    return body


def test_matches_endpoint_ranks_explains_and_costs(client, db, no_osrm):
    buyer = signup(client, "buyer", "m1@example.com")
    near = signup(client, "supplier", "m2@example.com")
    far = signup(client, "supplier", "m3@example.com")
    wet = signup(client, "supplier", "m4@example.com")
    near_f, far_f, wet_f = facility_id(client, near), facility_id(client, far), facility_id(client, wet)
    move(db, near_f, 12.30, 76.65)  # ~7 km from the buyer in Mysuru
    move(db, far_f, 12.97, 77.59)  # Bengaluru, ~127 km
    move(db, wet_f, 12.31, 76.64)

    near_id = client.post("/listings", json=fly_ash_listing(near_f, price_per_tonne=None), headers=near).json()["id"]
    far_id = client.post("/listings", json=fly_ash_listing(far_f, price_per_tonne="100"), headers=far).json()["id"]
    client.post("/listings", json=fly_ash_listing(wet_f, properties={"moisture_pct": 14}), headers=wet)
    client.post("/listings", json=fly_ash_listing(near_f, status="draft"), headers=near)  # drafts never match

    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    r = client.get(f"/requirements/{rid}/matches", headers=buyer)
    assert r.status_code == 200, r.text
    body = r.json()
    assert [m["listing_id"] for m in body["matches"]] == [near_id, far_id]
    assert body["excluded_count"] == 1 and body["excluded"][0]["reason"] == "Moisture 14% is above the 10% maximum"
    assert float(body["freight_rate_per_tonne_km"]) == 2.0

    best = body["matches"][0]
    assert best["score"] == sum(best["breakdown"].values())
    assert "Same material: Fly ash" in [x["text"] for x in best["reasons"]]
    assert "Moisture 8% ≤ 10% max" in [x["text"] for x in best["reasons"]]
    route = best["route"]
    assert route["estimated"] is True and route["duration_hours"] is None
    assert float(route["road_km"]) == pytest.approx(float(best["straight_line_km"]) * 1.3, abs=0.1)
    assert best["cost"]["price_per_tonne"] is None and best["cost"]["delivered_per_tonne"] is None
    assert float(best["cost"]["freight_per_tonne"]) == pytest.approx(float(route["road_km"]) * 2, abs=0.01)

    priced = body["matches"][1]["cost"]
    assert float(priced["delivered_per_tonne"]) == pytest.approx(100 + float(priced["freight_per_tonne"]))
    assert float(priced["monthly_cost"]) == pytest.approx(float(priced["delivered_per_tonne"]) * 250, abs=0.01)

    by_cost = client.get(f"/requirements/{rid}/matches?sort=delivered_cost", headers=buyer).json()
    assert [m["listing_id"] for m in by_cost["matches"]] == [far_id, near_id]  # priced first, "Price on request" after
    assert client.get(f"/requirements/{rid}/matches?sort=cheapest", headers=buyer).status_code == 422


def test_matches_only_for_own_requirements(client, no_osrm):
    buyer = signup(client, "buyer", "m5@example.com")
    other = signup(client, "buyer", "m6@example.com")
    supplier = signup(client, "supplier", "m7@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    assert client.get(f"/requirements/{rid}/matches", headers=other).status_code == 404
    assert client.get(f"/requirements/{rid}/matches", headers=supplier).status_code == 403


def test_request_quote(client, db, no_osrm):
    buyer = signup(client, "buyer", "q1@example.com")
    supplier = signup(client, "supplier", "q2@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    listing_id = client.post("/listings", json=fly_ash_listing(sfid), headers=supplier).json()["id"]
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]

    r = client.post("/enquiries", json={"listing_id": listing_id, "requirement_id": rid}, headers=buyer)
    assert r.status_code == 201 and r.json()["status"] == "enquiry"
    again = client.post("/enquiries", json={"listing_id": listing_id, "requirement_id": rid}, headers=buyer)
    assert again.json()["id"] == r.json()["id"]
    assert client.get(f"/requirements/{rid}/matches", headers=buyer).json()["matches"][0]["quote_requested"] is True

    # A public (unclaimed) profile can't receive quote requests.
    company = Company(name="Public Works Ltd", claimed=False)
    db.add(company)
    db.flush()
    facility = Facility(company_id=company.id, name="Plant", location=GeoPoint(lat=12.32, lng=76.62).to_wkb())
    db.add(facility)
    db.flush()
    material = db.scalar(select(Material).where(Material.name == "Fly ash"))
    public = Listing(facility_id=facility.id, material_id=material.id, title="Fly ash", status=ListingStatus.unclaimed_public)
    db.add(public)
    db.commit()
    r = client.post("/enquiries", json={"listing_id": public.id, "requirement_id": rid}, headers=buyer)
    assert r.status_code == 409 and "Invite them" in r.json()["detail"]
    matches = client.get(f"/requirements/{rid}/matches", headers=buyer).json()["matches"]
    assert {m["listing_id"]: m["company_claimed"] for m in matches}[public.id] is False

    draft_id = client.post("/listings", json=fly_ash_listing(sfid, status="draft"), headers=supplier).json()["id"]
    assert client.post("/enquiries", json={"listing_id": draft_id, "requirement_id": rid}, headers=buyer).status_code == 404
    assert client.post("/enquiries", json={"listing_id": listing_id, "requirement_id": rid}, headers=supplier).status_code == 403


def test_active_listing_alerts_matching_buyers(client, db, no_osrm):
    buyer = signup(client, "buyer", "al1@example.com")
    supplier = signup(client, "supplier", "al2@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    buyer_id = db.scalar(select(User.id).where(User.email == "al1@example.com"))

    def alerts() -> list[tuple[int, int, int]]:
        return [(a.user_id, a.listing_id, a.requirement_id) for a in db.scalars(select(Alert).where(Alert.requirement_id == rid))]

    draft = client.post("/listings", json=fly_ash_listing(sfid, status="draft"), headers=supplier).json()["id"]
    assert alerts() == []  # drafts don't alert
    client.patch(f"/listings/{draft}/status", json={"status": "active"}, headers=supplier)
    assert alerts() == [(buyer_id, draft, rid)]
    client.patch(f"/listings/{draft}/status", json={"status": "active"}, headers=supplier)
    assert len(alerts()) == 1  # no duplicates

    weak = fly_ash_listing(sfid, material_name="Bottom ash", composition=[], properties={}, quantity_tonnes_per_month="10")
    client.post("/listings", json=weak, headers=supplier)  # same category only, little quantity, specs unknown → below 60
    assert len(alerts()) == 1

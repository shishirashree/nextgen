"""P19: shared truck (OSRM /trip), callback requests, WhatsApp after acceptance.
Real services only: routing failures are real (a closed port), and the trip-parsing test uses the shape of a real OSRM reply."""
from decimal import Decimal

import pytest
from pydantic import ValidationError
from pydantic_core import PydanticCustomError

from app.config import get_settings
from app.schemas.common import GeoPoint, normalise_phone
from app.schemas.support import TicketIn
from app.services import cost, routing, support
from app.services.deals import whatsapp_url
from tests.test_deals import open_enquiry, quote_body
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, move
from tests.test_public_profiles import _admin_token
from tests.test_requirements import need

# Shape of a real reply from router.project-osrm.org /trip (source=first, destination=last, roundtrip=false),
# for 3 pickups + the buyer: OSRM visits input 2 before input 1.
OSRM_TRIP = {
    "code": "Ok",
    "waypoints": [
        {"waypoint_index": 0, "trips_index": 0, "location": [76.65, 12.3]},
        {"waypoint_index": 2, "trips_index": 0, "location": [76.7, 12.33]},
        {"waypoint_index": 1, "trips_index": 0, "location": [76.66, 12.31]},
        {"waypoint_index": 3, "trips_index": 0, "location": [76.611, 12.3502]},
    ],
    "trips": [{"distance": 19564.1, "duration": 1579.3, "geometry": {"type": "LineString", "coordinates": [[76.65, 12.3], [76.66, 12.31], [76.7, 12.33], [76.611, 12.3502]]}}],
}


# --- Shared truck --------------------------------------------------------------------


def test_trip_ordering_response_parsed():
    trip = routing.parse_trip(OSRM_TRIP, 4)
    assert trip.order == [0, 2, 1, 3]
    assert trip.road_km == Decimal("19.6") and trip.duration_hours == Decimal("0.44")
    assert trip.geometry[0] == (76.65, 12.3) and len(trip.geometry) == 4
    with pytest.raises(ValueError):
        routing.parse_trip({"code": "NoTrips", "message": "No trip visiting all destinations possible."}, 4)
    split = {**OSRM_TRIP, "waypoints": [{**w, "trips_index": i % 2} for i, w in enumerate(OSRM_TRIP["waypoints"])]}
    with pytest.raises(ValueError):
        routing.parse_trip(split, 4)


def test_real_osrm_trip_orders_pickups():
    """Calls the OSRM server in OSRM_URL. Skipped when it can't be reached from where the tests run."""
    pickups = [GeoPoint(lat=12.30, lng=76.65), GeoPoint(lat=12.33, lng=76.70)]
    trip = routing.shared_trip(pickups, GeoPoint(lat=12.3502, lng=76.6110))
    if trip is None:
        pytest.skip(f"OSRM at {get_settings().osrm_url} is not reachable")
    assert trip.order[0] == 0 and trip.order[-1] == 2 and sorted(trip.order) == [0, 1, 2]
    assert trip.road_km > 0 and len(trip.geometry) > 2


def test_capacity_trips_math():
    cap = Decimal(20)
    assert [cost.trips_needed(Decimal(t), cap) for t in ("5", "20", "20.5", "45")] == [1, 1, 2, 3]
    # Separate: 10 t × 30 km and 10 t × 40 km, one part-load trip each = 2 × 20 t-loads → (30 + 40) × 2 × 20 / 20 t
    separate = cost.truck_freight_per_tonne([(Decimal(10), Decimal(30)), (Decimal(10), Decimal(40))], Decimal(2), cap)
    assert separate == Decimal("140.00")
    # Shared: 20 t in one truck over a 45 km trip → 45 × 2 × 20 / 20 t
    shared = cost.truck_freight_per_tonne([(Decimal(20), Decimal(45))], Decimal(2), cap)
    assert shared == Decimal("90.00") and cost.saving_percent(separate, shared) == Decimal("35.7")
    # 45 t needs 3 trips: the cost is multiplied
    assert cost.truck_freight_per_tonne([(Decimal(45), Decimal(45))], Decimal(2), cap) == Decimal("120.00")
    assert cost.saving_percent(Decimal(100), Decimal(120)) == Decimal("-20.0")


def combined_setup(client, db, tag: str):
    buyer = signup(client, "buyer", f"{tag}-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer), quantity_tonnes_per_month="30"), headers=buyer).json()["id"]
    for n, qty in enumerate(["20", "15"]):
        s = signup(client, "supplier", f"{tag}-s{n}@example.com")
        fid = facility_id(client, s)
        move(db, fid, 12.30 + n / 50, 76.65)
        client.post("/listings", json=fly_ash_listing(fid, quantity_tonnes_per_month=qty, price_per_tonne="500"), headers=s)
    return buyer, rid


def test_osrm_failure_hides_shared_truck_but_keeps_separate_costs(client, db, osrm_unreachable):
    buyer, rid = combined_setup(client, db, "st1")
    out = client.get(f"/requirements/{rid}/combined", headers=buyer).json()
    assert out["combined"] is not None and out["shared_truck"] is None
    assert "unavailable" in out["shared_truck_unavailable"]
    parts = out["combined"]["parts"]
    assert all(p["road_km_estimated"] and p["delivered_per_tonne"] is not None for p in parts)
    assert client.get(f"/requirements/{rid}/combined?truck_capacity=0", headers=buyer).status_code == 422


def test_shared_truck_with_real_osrm(client, db, fresh_cache, monkeypatch):
    """End to end against the OSRM server in OSRM_URL; skipped when it can't be reached."""
    monkeypatch.setattr(get_settings(), "freight_rate_per_tonne_km", 2.0)
    buyer, rid = combined_setup(client, db, "st2")
    out = client.get(f"/requirements/{rid}/combined?truck_capacity=20", headers=buyer).json()
    truck = out["shared_truck"]
    if truck is None:
        pytest.skip(f"OSRM at {get_settings().osrm_url} is not reachable")
    parts = out["combined"]["parts"]
    assert sorted(truck["pickup_order"]) == sorted(p["listing_id"] for p in parts) and truck["pickup_order"][0] == parts[0]["listing_id"]
    assert truck["shared_trips"] == 2  # 30 t on a 20 t truck
    assert Decimal(truck["shared_km_total"]) == Decimal(truck["shared_km_per_trip"]) * 2
    assert Decimal(truck["separate_km_per_trip"]) == sum(Decimal(p["road_km"]) for p in parts)
    assert truck["label"] == "Estimate — actual freight depends on transporter quote."


# --- Callbacks -----------------------------------------------------------------------


def test_phone_numbers_are_normalised():
    assert normalise_phone("98450 12345") == "+919845012345"
    assert normalise_phone("+91-98450-12345") == "+919845012345"
    assert normalise_phone("09845012345") == "+919845012345"
    for bad in ("12345", "5845012345", "+44 7700 900123"):
        with pytest.raises(PydanticCustomError):
            normalise_phone(bad)


CALLBACK = {"name": "Ravi", "phone": "98450 12345", "preferred_language": "kn", "preferred_time": "Weekday mornings", "topic": "How to list rice husk"}


@pytest.fixture()
def fresh_callbacks():
    support._callbacks.clear()
    yield
    support._callbacks.clear()


def test_callbacks_public_and_admin_queue(client, db, fresh_callbacks):
    r = client.post("/callbacks", json=CALLBACK)  # not logged in
    assert r.status_code == 201 and r.json()["status"] == "open"
    assert client.post("/callbacks", json={**CALLBACK, "phone": "123"}).status_code == 422
    assert client.post("/callbacks", json={**CALLBACK, "preferred_language": "ta"}).status_code == 422

    farmer = signup(client, "supplier", "cb-farmer@example.com")
    assert client.post("/callbacks", json=CALLBACK, headers=farmer).status_code == 201
    with pytest.raises(ValidationError):
        TicketIn(category="callback", subject="Call me", message="Please call me back soon.")

    token = _admin_token(client, db)
    admin = {"Authorization": f"Bearer {token}"}
    queue = client.get("/admin/support/tickets?queue=callbacks&status=open", headers=admin).json()
    assert len(queue) == 2 and {q["phone"] for q in queue} == {"+919845012345"}
    public, mine = sorted(queue, key=lambda q: q["user_email"] or "")
    assert public["user_email"] is None and public["contact_name"] == "Ravi" and public["preferred_language"] == "kn"
    assert mine["user_email"] == "cb-farmer@example.com"
    assert client.get("/admin/support/tickets", headers=admin).json() == []  # callbacks stay out of the ticket list

    called = client.post(f"/admin/support/tickets/{public['id']}/resolve", headers=admin)
    assert called.status_code == 200 and called.json()["status"] == "resolved"
    assert len(client.get("/admin/support/tickets?queue=callbacks&status=open", headers=admin).json()) == 1
    assert client.get("/admin/support/tickets?queue=callbacks", headers=farmer).status_code == 403


def test_callback_rate_limit(client, fresh_callbacks):
    for _ in range(support.CALLBACK_LIMIT):
        assert client.post("/callbacks", json=CALLBACK).status_code == 201
    r = client.post("/callbacks", json=CALLBACK)
    assert r.status_code == 429


# --- WhatsApp --------------------------------------------------------------------------


def test_whatsapp_url():
    assert whatsapp_url("+919845012345", "Enquiry #7 (Fly ash)") == "https://wa.me/919845012345?text=Enquiry%20%237%20%28Fly%20ash%29"
    assert whatsapp_url(None, "Hi") == "https://wa.me/?text=Hi"


def test_whatsapp_hidden_before_acceptance(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "wa")
    assert client.put("/company/contact-phone", json={"contact_phone": "98450 12345"}, headers=supplier).json() == {"contact_phone": "+919845012345"}
    assert client.put("/company/contact-phone", json={"contact_phone": "12"}, headers=supplier).status_code == 422

    before = client.get(f"/enquiries/{enquiry}", headers=buyer).json()
    assert before["contacts"] is None and "919845012345" not in str(before)
    quote_id = client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=supplier).json()["quotes"][-1]["id"]
    assert client.get(f"/enquiries/{enquiry}", headers=buyer).json()["contacts"] is None  # a sent quote is not enough

    detail = client.post(f"/enquiries/{enquiry}/quotes/{quote_id}/accept", headers=buyer).json()
    contacts = detail["contacts"]
    assert contacts["supplier_phone"] == "+919845012345" and contacts["buyer_phone"] is None
    assert contacts["whatsapp_url"].startswith("https://wa.me/919845012345?text=") and f"%23{enquiry}" in contacts["whatsapp_url"]
    # The supplier's link goes to the buyer, who has no phone on file: WhatsApp asks whom to send it to.
    supplier_view = client.get(f"/enquiries/{enquiry}", headers=supplier).json()
    assert supplier_view["contacts"]["whatsapp_url"].startswith("https://wa.me/?text=") and supplier_view["my_company_phone"] == "+919845012345"

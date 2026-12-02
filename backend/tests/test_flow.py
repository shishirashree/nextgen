"""A5: the whole product in one pass, through the HTTP API only.
signup (both roles) → PDF extraction → listing → requirement → matches → AI advisor → combined option + shared truck
→ enquiry → quote accepted → WhatsApp visible → deal → delivered → rating → chatbot reply, plus the landing-page counts.
The LLM provider and the OSRM /trip reply are replaced here (tests only); everything else is the real code path."""
import json
from decimal import Decimal

import pytest

from app.services import advisor, assistant, llm, routing
from app.services.llm import LLMError
from tests.test_deals import quote_body, terms
from tests.test_extraction import make_pdf
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, move
from tests.test_requirements import need

DISCLAIMER = "Potential match — companies must verify technical suitability."

SDS = [
    "SAFETY DATA SHEET",
    "Product name: Fly ash",
    "Classification: Not classified as hazardous",
    "SiO2 CAS 7631-86-9 55-60 %",
    "Physical state: Solid, powder",
    "Moisture: 8 %",
]

EXTRACTED = {
    "doc_type": {"value": "SDS", "source_snippet": "SAFETY DATA SHEET"},
    "material_name": {"value": "Fly ash", "source_snippet": "Product name: Fly ash"},
    "category": {"value": None, "source_snippet": None},
    "physical_form": {"value": "Solid, powder", "source_snippet": "Physical state: Solid, powder"},
    "composition": [
        {"component": "SiO2", "cas_no": "7631-86-9", "percent_min": 55, "percent_max": 60, "source_snippet": "SiO2 CAS 7631-86-9 55-60 %"},
    ],
    "properties": {"moisture_pct": {"value": 8, "source_snippet": "Moisture: 8 %"}},
    "hazard_classification": {"value": "Not classified as hazardous", "source_snippet": "Classification: Not classified as hazardous"},
    "is_hazardous": {"value": False, "source_snippet": "Not classified as hazardous"},
    "quantity": {"value": None, "source_snippet": None},
    "unit": {"value": None, "source_snippet": None},
    "location_text": {"value": None, "source_snippet": None},
}  # fmt: skip


@pytest.fixture()
def fake_llm(monkeypatch):
    """Queued replies in place of the provider call; caches and rate limits start empty."""
    replies: list[str | LLMError] = []

    def complete(system: str, prompt: str, schema=None) -> str:
        reply = replies.pop(0)
        if isinstance(reply, LLMError):
            raise reply
        return reply

    monkeypatch.setattr(llm, "_complete", complete)
    advisor._cache.clear()
    assistant._sent.clear()
    yield replies
    advisor._cache.clear()
    assistant._sent.clear()


@pytest.fixture()
def osrm_trip(monkeypatch):
    """OSRM /trip answers in the shape of a real reply (pickups in input order, buyer last); the distance table stays unreachable."""

    def trip(points):
        return {
            "code": "Ok",
            "waypoints": [{"waypoint_index": i, "trips_index": 0, "location": [p.lng, p.lat]} for i, p in enumerate(points)],
            "trips": [{"distance": 9400.0, "duration": 1080.0, "geometry": {"type": "LineString", "coordinates": [[p.lng, p.lat] for p in points]}}],
        }

    monkeypatch.setattr(routing, "_fetch_trip", trip)


def test_end_to_end_flow(client, db, osrm_unreachable, osrm_trip, fake_llm, uploads_dir):
    replies = fake_llm
    stats_before = client.get("/stats").json()

    # 1. Signup, both roles.
    buyer = signup(client, "buyer", "flow-b@example.com")
    supplier = signup(client, "supplier", "flow-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)

    # 2. PDF extraction: the supplier uploads an SDS, reviews the AI values and saves them.
    replies.append(json.dumps(EXTRACTED))
    r = client.post("/extract", files={"file": ("fly-ash-sds.pdf", make_pdf(SDS), "application/pdf")}, headers=supplier)
    assert r.status_code == 201, r.text
    extraction = r.json()
    assert extraction["reviewed"] is False and extraction["fields"]["material_name"] == "Fly ash"
    assert extraction["source_snippets"]["properties.moisture_pct"] == "Moisture: 8 %"
    reviewed = client.put(f"/extractions/{extraction['id']}", json={**extraction["fields"], "category": "Coal combustion residue"}, headers=supplier)
    assert reviewed.status_code == 200 and reviewed.json()["reviewed"] is True

    # 3. Listing from the reviewed extraction; its PDF becomes the listing's document.
    body = fly_ash_listing(sfid, extraction_id=extraction["id"], quantity_tonnes_per_month="20", price_per_tonne="500")
    r = client.post("/listings", json=body, headers=supplier)
    assert r.status_code == 201, r.text
    listing = r.json()
    assert listing["extraction_id"] == extraction["id"] and listing["status"] == "active"
    # A second supplier, so one listing alone cannot cover the buyer's need.
    supplier2 = signup(client, "supplier", "flow-s2@example.com")
    s2fid = facility_id(client, supplier2)
    move(db, s2fid, 12.32, 76.65)
    listing2 = client.post("/listings", json=fly_ash_listing(s2fid, quantity_tonnes_per_month="15", price_per_tonne="520"), headers=supplier2).json()

    # 4. Requirement.
    r = client.post("/requirements", json=need(facility_id(client, buyer), quantity_tonnes_per_month="30"), headers=buyer)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]

    # 5. Matches, with reasons and delivered cost.
    out = client.get(f"/requirements/{rid}/matches", headers=buyer).json()
    matches = {m["listing_id"]: m for m in out["matches"]}
    assert set(matches) == {listing["id"], listing2["id"]}
    first = matches[listing["id"]]
    assert first["score"] > 0 and first["reasons"]
    assert first["route"]["estimated"] is True  # the distance table is unreachable here: straight line × 1.3
    assert Decimal(first["cost"]["delivered_per_tonne"]) == Decimal(first["cost"]["price_per_tonne"]) + Decimal(first["cost"]["freight_per_tonne"])

    # 6. AI advisor over those matches.
    replies.append(json.dumps({
        "best_pick_listing_id": listing["id"],
        "summary": "Both options meet the silica need. Ask each supplier for a recent test report.",
        "per_option": [{"listing_id": listing["id"], "pros": ["Closest supplier"], "cons": [], "next_step": "Request a quote"}],
        "questions_to_ask_supplier": ["Can you share a recent test report?"],
    }))  # fmt: skip
    advice = client.get(f"/requirements/{rid}/advice", headers=buyer).json()["advice"]
    assert advice["best_pick_listing_id"] == listing["id"] and advice["dropped"] == 0
    assert advice["per_option"][0]["company_name"] == first["company_name"]

    # 7. Combined option (20 t + 15 t for a 30 t need) and the shared truck.
    out = client.get(f"/requirements/{rid}/combined?truck_capacity=20", headers=buyer).json()
    assert out["single_supplier_covers"] is False
    parts = out["combined"]["parts"]
    assert {p["listing_id"] for p in parts} == {listing["id"], listing2["id"]}
    assert sum(Decimal(p["tonnes_allocated"]) for p in parts) == 30
    truck = out["shared_truck"]
    assert truck is not None and truck["pickup_order"] == [p["listing_id"] for p in parts]
    assert Decimal(truck["shared_km_per_trip"]) == Decimal("9.4") and truck["shared_trips"] == 2  # 30 t on a 20 t truck
    assert truck["label"] == "Estimate — actual freight depends on transporter quote."

    # 8. Enquiry (request a quote) opens the deal room.
    r = client.post("/enquiries", json={"listing_id": listing["id"], "requirement_id": rid}, headers=buyer)
    assert r.status_code == 201, r.text
    enquiry = r.json()["id"]
    opening = client.get(f"/enquiries/{enquiry}/messages", headers=supplier).json()[0]["body"]
    assert DISCLAIMER in opening

    # 9. Quote accepted → contacts and WhatsApp become visible, not before.
    client.put("/company/contact-phone", json={"contact_phone": "98450 12345"}, headers=supplier)
    quote = client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(quantity_tonnes="20"), headers=supplier).json()
    assert quote["contacts"] is None and "919845012345" not in str(client.get(f"/enquiries/{enquiry}", headers=buyer).json())
    detail = client.post(f"/enquiries/{enquiry}/quotes/{quote['quotes'][-1]['id']}/accept", headers=buyer).json()
    assert detail["contacts"]["supplier_emails"] == ["flow-s@example.com"]
    assert detail["contacts"]["whatsapp_url"].startswith("https://wa.me/919845012345?text=")

    # 10. Deal: summary, both sides accept.
    assert client.post(f"/enquiries/{enquiry}/deal", headers=buyer).status_code == 201
    client.put(f"/enquiries/{enquiry}/deal", json=terms(quantity_tonnes="20"), headers=buyer)
    client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer)
    detail = client.post(f"/enquiries/{enquiry}/deal/accept", headers=supplier).json()
    assert detail["status"] == "terms_agreed" and detail["deal"]["status"] == "agreed"

    # 11. Delivered.
    detail = client.post(f"/enquiries/{enquiry}/status", json={"status": "delivered"}, headers=buyer).json()
    assert detail["status"] == "delivered" and detail["deal"]["status"] == "completed"

    # 12. Ratings from both sides.
    r = client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 5, "timeliness": 4, "communication": 5}, headers=buyer)
    assert r.status_code == 201 and r.json()["supplier"]["trust_score"] is not None
    assert client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 4, "timeliness": 4, "communication": 4}, headers=supplier).status_code == 201

    # 13. Chatbot reply with a link to the buyer's own deal room only.
    replies.append(json.dumps({
        "reply": "Your fly ash deal is delivered. You can open the deal summary.",
        "actions": [{"label": "Deal summary", "href": f"/deals/{enquiry}/summary"}, {"label": "Elsewhere", "href": "https://evil.example"}],
        "unsure": False,
    }))  # fmt: skip
    r = client.post("/assistant/chat", json={"message": "What happened with my fly ash deal?", "page": f"/deals/{enquiry}"}, headers=buyer)
    assert r.status_code == 200, r.text
    chat = r.json()
    assert chat["refused"] is False and chat["reply"].startswith("Your fly ash deal is delivered")
    assert chat["actions"] == [{"label": "Deal summary", "href": f"/deals/{enquiry}/summary"}]

    # Landing-page counts follow the live data.
    stats = client.get("/stats").json()
    assert stats["active_listings"] - stats_before["active_listings"] == 2
    assert stats["open_requirements"] - stats_before["open_requirements"] == 1
    assert stats["companies_joined"] - stats_before["companies_joined"] == 3
    assert Decimal(stats["tonnes_delivered"]) - Decimal(stats_before["tonnes_delivered"]) == 20
    assert replies == []  # every queued LLM reply was used


def test_public_stats_need_no_login_and_skip_unclaimed_and_drafts(client, db):
    from app.models import Company
    from app.services.dashboard import public_counts

    before = public_counts(db)
    db.add(Company(name="Public profile only"))  # imported, unclaimed
    db.commit()
    supplier = signup(client, "supplier", "stats-s@example.com")
    client.post("/listings", json=fly_ash_listing(facility_id(client, supplier), status="draft"), headers=supplier)

    after = client.get("/stats")  # no login
    assert after.status_code == 200
    got = after.json()
    assert got["public_profiles"] - before["public_profiles"] == 1
    assert got["companies_joined"] - before["companies_joined"] == 1
    assert got["active_listings"] == before["active_listings"]  # a draft is not an active listing
    assert Decimal(got["tonnes_delivered"]) == before["tonnes_delivered"]

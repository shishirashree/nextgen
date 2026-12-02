"""Deal room (P11), quotes, calls and meetings (P12), deal summary and ratings (P13)."""
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect

from app.models import Company, EnquiryStatus, Meeting, User
from app.services import deals, meetings
from app.services.errors import ServiceError
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, move
from tests.test_requirements import need

E = EnquiryStatus


# --- Pure rules ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("current", "target"),
    [(E.enquiry, E.quote), (E.quote, E.sample_test), (E.quote, E.terms_agreed), (E.sample_test, E.terms_agreed), (E.terms_agreed, E.delivered)],
)
def test_allowed_transitions(current, target):
    deals.check_transition(current, target)


@pytest.mark.parametrize(
    ("current", "target"),
    [
        (E.enquiry, E.sample_test),
        (E.enquiry, E.terms_agreed),
        (E.enquiry, E.delivered),
        (E.quote, E.delivered),
        (E.sample_test, E.quote),
        (E.terms_agreed, E.sample_test),
        (E.delivered, E.terms_agreed),
        (E.cancelled, E.quote),
    ],
)
def test_blocked_transitions(current, target):
    with pytest.raises(ServiceError) as err:
        deals.check_transition(current, target)
    assert err.value.status_code == 409


def test_deal_value_and_platform_fee():
    value = deals.deal_value(Decimal("850.50"), Decimal("120.5"))
    assert value == Decimal("102485.25")
    assert deals.platform_fee(value, Decimal("2")) == Decimal("2049.71")
    assert deals.platform_fee(Decimal("1000.00"), Decimal("2.5")) == Decimal("25.00")
    assert deals.platform_fee(Decimal("0"), Decimal("2")) == Decimal("0.00")


def test_meeting_url_and_ics(monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "jitsi_domain", "meet.jit.si/")
    assert meetings.meeting_url("Room-1") == "https://meet.jit.si/Room-1"
    monkeypatch.setattr(get_settings(), "jitsi_domain", "https://8x8.vc/app-id")
    assert meetings.meeting_url("Room-1") == "https://8x8.vc/app-id/Room-1"

    start = datetime(2026, 12, 10, 5, 0, tzinfo=UTC)
    meeting = Meeting(id=7, scheduled_at=start, duration_minutes=45, room_name="SymbioMatch-deal-1-abc")
    ics = meetings.meeting_ics(meeting, "Fly ash; trial, batch 1", "A long description " * 8, now=start)
    assert ics.startswith("BEGIN:VCALENDAR\r\n") and ics.endswith("END:VCALENDAR\r\n")
    assert "\r\nDTSTART:20261210T050000Z\r\n" in ics and "\r\nDTEND:20261210T054500Z\r\n" in ics
    assert "SUMMARY:Fly ash\\; trial\\, batch 1\r\n" in ics
    assert "URL:https://8x8.vc/app-id/SymbioMatch-deal-1-abc\r\n" in ics
    assert all(len(line.encode()) <= 75 for line in ics.split("\r\n"))
    assert "\r\n " in ics  # the long description is folded
    assert meetings.when_text(start) == "Thu 10 Dec 2026, 10:30 AM IST"


# --- API helpers ---------------------------------------------------------------


def open_enquiry(client, db, tag: str, *, hazardous=False, price="500"):
    buyer = signup(client, "buyer", f"{tag}-b@example.com")
    supplier = signup(client, "supplier", f"{tag}-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    listing = client.post("/listings", json=fly_ash_listing(sfid, price_per_tonne=price, is_hazardous=hazardous), headers=supplier).json()["id"]
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    enquiry = client.post("/enquiries", json={"listing_id": listing, "requirement_id": rid}, headers=buyer).json()["id"]
    return buyer, supplier, enquiry


def quote_body(**overrides):
    body = {"price_per_tonne": "480", "quantity_tonnes": "200", "freight_by": "buyer", "valid_until": str(date.today() + timedelta(days=7))}
    body.update(overrides)
    return body


def accept_quote(client, buyer, supplier, enquiry):
    detail = client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=supplier).json()
    quote_id = detail["quotes"][-1]["id"]
    r = client.post(f"/enquiries/{enquiry}/quotes/{quote_id}/accept", headers=buyer)
    assert r.status_code == 200, r.text
    return r.json()


def cookie(headers) -> dict[str, str]:
    return {"cookie": f"sm_access={headers['Authorization'][7:]}"}


# --- P11: enquiry, chat, files --------------------------------------------------


def test_enquiry_opens_with_delivered_cost_estimate(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d1")
    history = client.get(f"/enquiries/{enquiry}/messages", headers=supplier).json()
    assert len(history) == 1
    first = history[0]
    assert first["is_system"] is True and first["sender_side"] == "buyer"
    assert "Estimated delivered cost: ₹" in first["body"] and "listed price ₹500.00" in first["body"]
    assert "(estimated — routing unavailable)" in first["body"]
    assert "Potential match — companies must verify technical suitability." in first["body"]

    listed = client.get("/enquiries", headers=supplier).json()
    assert [e["id"] for e in listed] == [enquiry] and listed[0]["unread_count"] == 0  # supplier just read the history
    assert client.get("/enquiries", headers=buyer).json()[0]["unread_count"] == 0  # the buyer sent it


def test_non_party_cannot_read_or_join(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d2")
    outsider = signup(client, "buyer", "d2-x@example.com")
    assert client.get(f"/enquiries/{enquiry}/messages", headers=outsider).status_code == 404
    assert client.get(f"/enquiries/{enquiry}", headers=outsider).status_code == 404
    assert client.get("/enquiries", headers=outsider).json() == []

    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/ws/enquiries/{enquiry}", headers=cookie(outsider)) as ws:
            ws.receive_json()
    with pytest.raises(WebSocketDisconnect):  # not logged in
        with client.websocket_connect(f"/ws/enquiries/{enquiry}") as ws:
            ws.receive_json()
    with pytest.raises(WebSocketDisconnect):  # another website using the login cookie
        with client.websocket_connect(f"/ws/enquiries/{enquiry}", headers={**cookie(buyer), "origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_live_chat_between_the_two_parties(client, db, no_osrm, uploads_dir):
    buyer, supplier, enquiry = open_enquiry(client, db, "d3")
    with client.websocket_connect(f"/ws/enquiries/{enquiry}", headers=cookie(buyer)) as b, client.websocket_connect(
        f"/ws/enquiries/{enquiry}", headers={**cookie(supplier), "origin": "http://localhost:3000"}
    ) as s:
        b.send_json({"type": "message", "body": "  Can you share the latest test report?  "})
        got = s.receive_json()
        assert got["type"] == "message" and got["message"]["body"] == "Can you share the latest test report?"
        assert got["message"]["sender_side"] == "buyer"
        assert b.receive_json()["message"]["id"] == got["message"]["id"]

        assert client.get("/enquiries", headers=supplier).json()[0]["unread_count"] == 2  # the opening estimate and this
        s.send_json({"type": "read", "message_id": got["message"]["id"]})
        s.send_json({"type": "message", "body": "   "})
        assert s.receive_json() == {"type": "error", "detail": "Type a message first."}
        s.send_text("not json")
        assert s.receive_json() == {"type": "error", "detail": "Message could not be read."}

        # A file shared over HTTP reaches both sockets too.
        r = client.post(
            f"/enquiries/{enquiry}/attachments",
            files={"file": ("test-report.pdf", b"%PDF-1.4 test", "application/pdf")},
            data={"note": "Latest XRF report"},
            headers=supplier,
        )
        assert r.status_code == 201, r.text
        shared = b.receive_json()["message"]
        assert shared["attachment_name"] == "test-report.pdf" and shared["body"] == "Latest XRF report"

    assert client.get("/enquiries", headers=supplier).json()[0]["unread_count"] == 0
    assert client.get("/enquiries", headers=buyer).json()[0]["unread_count"] == 1  # the file
    download = client.get(f"/enquiries/{enquiry}/attachments/{shared['id']}", headers=buyer)
    assert download.status_code == 200 and download.content == b"%PDF-1.4 test"
    outsider = signup(client, "supplier", "d3-x@example.com")
    assert client.get(f"/enquiries/{enquiry}/attachments/{shared['id']}", headers=outsider).status_code == 404
    bad = client.post(f"/enquiries/{enquiry}/attachments", files={"file": ("run.exe", b"MZ", "application/octet-stream")}, headers=buyer)
    assert bad.status_code == 415


# --- P12: quotes, status, calls, meetings ----------------------------------------


def test_quote_flow_reveals_contacts_only_after_acceptance(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d4")
    assert client.get(f"/enquiries/{enquiry}", headers=buyer).json()["contacts"] is None
    assert client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=buyer).status_code == 403
    past = quote_body(valid_until=str(date.today() - timedelta(days=1)))
    assert client.post(f"/enquiries/{enquiry}/quotes", json=past, headers=supplier).status_code == 422

    detail = client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=supplier).json()
    assert detail["quotes"][0]["status"] == "sent" and detail["contacts"] is None
    assert client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=supplier).status_code == 409  # one pending at a time
    first = detail["quotes"][0]["id"]
    assert client.post(f"/enquiries/{enquiry}/quotes/{first}/accept", headers=supplier).status_code == 403
    assert client.post(f"/enquiries/{enquiry}/quotes/{first}/reject", headers=buyer).json()["quotes"][0]["status"] == "rejected"

    detail = accept_quote(client, buyer, supplier, enquiry)
    assert detail["status"] == "quote"
    contacts = detail["contacts"]
    assert (contacts["buyer_emails"], contacts["supplier_emails"]) == (["d4-b@example.com"], ["d4-s@example.com"])
    assert client.get(f"/enquiries/{enquiry}", headers=supplier).json()["contacts"]["buyer_emails"] == ["d4-b@example.com"]
    assert client.post(f"/enquiries/{enquiry}/quotes", json=quote_body(), headers=supplier).status_code == 409
    bodies = [m["body"] for m in client.get(f"/enquiries/{enquiry}/messages", headers=buyer).json()]
    assert bodies[-1] == "Quote accepted. Contact details are now visible to both companies."


def test_status_transitions_through_the_api(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d5")
    to_sample = {"status": "sample_test", "note": "Sending 5 kg for a mix trial"}
    assert client.post(f"/enquiries/{enquiry}/status", json=to_sample, headers=buyer).status_code == 409  # no quote yet
    assert client.post(f"/enquiries/{enquiry}/status", json={"status": "terms_agreed"}, headers=buyer).status_code == 422
    accept_quote(client, buyer, supplier, enquiry)
    assert client.post(f"/enquiries/{enquiry}/status", json={"status": "delivered"}, headers=buyer).status_code == 409
    r = client.post(f"/enquiries/{enquiry}/status", json=to_sample, headers=supplier)
    assert r.status_code == 200 and r.json()["status"] == "sample_test"
    assert client.post(f"/enquiries/{enquiry}/status", json=to_sample, headers=buyer).status_code == 409  # already there
    last = client.get(f"/enquiries/{enquiry}/messages", headers=buyer).json()[-1]["body"]
    assert last == "Moved to Sample test by the supplier. Note: Sending 5 kg for a mix trial"


def test_call_and_meeting(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d6")
    with client.websocket_connect(f"/ws/enquiries/{enquiry}", headers=cookie(supplier)) as s:
        call = client.post(f"/enquiries/{enquiry}/call", headers=buyer).json()
        assert call["url"].endswith("/" + call["room_name"]) and call["room_name"].startswith(f"SymbioMatch-deal-{enquiry}-")
        assert call["url"] in s.receive_json()["message"]["body"]  # the supplier sees "Join" live
    # Both companies start calls: they all get the same room, so they actually meet.
    again = client.post(f"/enquiries/{enquiry}/call", headers=supplier).json()
    assert again["room_name"] == call["room_name"] and again["url"] == call["url"]
    detail = client.get(f"/enquiries/{enquiry}", headers=supplier).json()
    assert detail["call_prefix"] == call["url"].rsplit(call["room_name"], 1)[0] + f"SymbioMatch-deal-{enquiry}-"
    assert call["url"].startswith(detail["call_prefix"])

    soon = (datetime.now(UTC) + timedelta(days=1)).replace(microsecond=0)
    past = {"scheduled_at": (datetime.now(UTC) - timedelta(hours=1)).isoformat()}
    assert client.post(f"/enquiries/{enquiry}/meetings", json=past, headers=buyer).status_code == 422
    assert client.post(f"/enquiries/{enquiry}/meetings", json={"scheduled_at": "2030-01-01T10:00:00"}, headers=buyer).status_code == 422  # no zone
    detail = client.post(f"/enquiries/{enquiry}/meetings", json={"scheduled_at": soon.isoformat(), "duration_minutes": 60}, headers=buyer).json()
    meeting = detail["meetings"][0]
    assert meeting["duration_minutes"] == 60 and meeting["room_name"] != call["room_name"]
    ics = client.get(f"/enquiries/{enquiry}/meetings/{meeting['id']}/ics", headers=supplier)
    assert ics.status_code == 200 and ics.headers["content-type"].startswith("text/calendar")
    assert "attachment" in ics.headers["content-disposition"]
    assert f"DTSTART:{soon:%Y%m%dT%H%M%SZ}" in ics.text and meeting["url"] in ics.text.replace("\r\n ", "")
    outsider = signup(client, "buyer", "d6-x@example.com")
    assert client.get(f"/enquiries/{enquiry}/meetings/{meeting['id']}/ics", headers=outsider).status_code == 404


# --- P13: deal summary, acceptance, delivery, ratings ----------------------------


def terms(**overrides):
    body = {
        "quantity_tonnes": "200",
        "price_per_tonne": "480",
        "freight_by": "buyer",
        "delivery_schedule": "50 t per week from 15 Dec",
        "payment_terms": "30 days after delivery",
    }
    body.update(overrides)
    return body


def test_full_deal_to_delivered_and_rating_updates_trust(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d7")
    assert client.post(f"/enquiries/{enquiry}/deal", headers=buyer).status_code == 409  # no accepted quote
    accept_quote(client, buyer, supplier, enquiry)

    deal = client.post(f"/enquiries/{enquiry}/deal", headers=supplier).json()["deal"]
    assert deal["material_name"] == "Fly ash"
    assert deal["terms"]["payment_terms"] == "" and "250 t per month" in deal["terms"]["delivery_schedule"]
    assert Decimal(deal["deal_value"]) == Decimal("96000.00") and Decimal(deal["platform_fee"]) == Decimal("1920.00")
    assert client.post(f"/enquiries/{enquiry}/deal", headers=buyer).status_code == 409  # only one
    assert client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer).status_code == 422  # payment terms missing

    deal = client.put(f"/enquiries/{enquiry}/deal", json=terms(quantity_tonnes="100"), headers=buyer).json()["deal"]
    assert Decimal(deal["deal_value"]) == Decimal("48000.00") and Decimal(deal["platform_fee"]) == Decimal("960.00")
    assert client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer).json()["deal"]["buyer_accepted"] is True
    assert client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer).status_code == 409  # double accept
    # Editing clears both acceptances.
    deal = client.put(f"/enquiries/{enquiry}/deal", json=terms(), headers=supplier).json()["deal"]
    assert (deal["buyer_accepted"], deal["supplier_accepted"]) == (False, False)
    client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer)
    assert client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 5, "timeliness": 5, "communication": 5}, headers=buyer).status_code == 409
    detail = client.post(f"/enquiries/{enquiry}/deal/accept", headers=supplier).json()
    assert detail["status"] == "terms_agreed" and detail["deal"]["status"] == "agreed"
    assert client.put(f"/enquiries/{enquiry}/deal", json=terms(), headers=buyer).status_code == 409  # agreed terms are fixed

    detail = client.post(f"/enquiries/{enquiry}/status", json={"status": "delivered"}, headers=buyer).json()
    assert detail["status"] == "delivered" and detail["deal"]["status"] == "completed"

    r = client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 5, "timeliness": 4, "communication": 3, "comment": "Good"}, headers=buyer)
    assert r.status_code == 201 and r.json()["ratings"][0]["from_side"] == "buyer"
    assert r.json()["supplier"]["trust_score"] == 4.0
    again = client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 1, "timeliness": 1, "communication": 1}, headers=buyer)
    assert again.status_code == 409  # one rating per company per deal
    client.post(f"/enquiries/{enquiry}/ratings", json={"quality": 2, "timeliness": 2, "communication": 2}, headers=supplier)

    supplier_company = db.scalar(select(User.company_id).where(User.email == "d7-s@example.com"))
    buyer_company = db.scalar(select(User.company_id).where(User.email == "d7-b@example.com"))
    db.expire_all()
    assert db.get(Company, supplier_company).trust_score == 4.0 and db.get(Company, buyer_company).trust_score == 2.0
    assert deals.trust_score(db, supplier_company) == 4.0

    listed = client.get("/deals", headers=supplier).json()
    assert listed[0]["enquiry_id"] == enquiry and listed[0]["status"] == "completed" and Decimal(listed[0]["deal_value"]) == Decimal("96000.00")
    assert listed[0]["other_company"] == "Buyer Test Pvt Ltd"


def test_hazardous_deal_blocked_unless_buyer_is_spcb_authorised(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "d8", hazardous=True)
    accept_quote(client, buyer, supplier, enquiry)
    client.post(f"/enquiries/{enquiry}/deal", headers=buyer)
    client.put(f"/enquiries/{enquiry}/deal", json=terms(), headers=buyer)
    for side in (buyer, supplier):
        r = client.post(f"/enquiries/{enquiry}/deal/accept", headers=side)
        assert r.status_code == 409 and "SPCB-authorised" in r.json()["detail"]

    buyer_company = db.scalar(select(User.company_id).where(User.email == "d8-b@example.com"))
    db.get(Company, buyer_company).spcb_authorised = True
    db.commit()
    client.post(f"/enquiries/{enquiry}/deal/accept", headers=buyer)
    assert client.post(f"/enquiries/{enquiry}/deal/accept", headers=supplier).json()["status"] == "terms_agreed"


def test_trust_score_is_null_without_ratings(db):
    company = Company(name="New Co")
    db.add(company)
    db.flush()
    assert deals.trust_score(db, company.id) is None

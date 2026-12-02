"""Deal-room calls: one room per deal, shared by both companies, unguessable, and closed to anyone outside the deal."""
import re

from app.config import get_settings
from app.services import meetings
from tests.test_deals import open_enquiry
from tests.test_listings import signup


def test_both_companies_get_the_same_room_and_the_secret_is_kept(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "call1")
    first = client.post(f"/enquiries/{enquiry}/call", headers=buyer).json()
    second = client.post(f"/enquiries/{enquiry}/call", headers=supplier).json()
    assert first["room_name"] == second["room_name"]
    assert re.fullmatch(rf"SymbioMatch-deal-{enquiry}-[0-9a-f]{{32}}", first["room_name"])  # id + 128 random bits
    from app.models import Enquiry

    stored = db.get(Enquiry, enquiry).call_secret
    assert first["room_name"].endswith(stored)


def test_each_deal_gets_its_own_secret(client, db, no_osrm):
    buyer, _, first = open_enquiry(client, db, "call2")
    buyer2, _, second = open_enquiry(client, db, "call3")
    a = client.post(f"/enquiries/{first}/call", headers=buyer).json()["room_name"]
    b = client.post(f"/enquiries/{second}/call", headers=buyer2).json()["room_name"]
    assert a.split("-")[-1] != b.split("-")[-1]


def test_a_company_outside_the_deal_cannot_get_the_room(client, db, no_osrm):
    _, _, enquiry = open_enquiry(client, db, "call4")
    outsider = signup(client, "buyer", "call-outsider@example.com")
    # 404, not 403: the same rule as every enquiry route, so outsiders cannot tell which enquiry ids exist.
    assert client.post(f"/enquiries/{enquiry}/call", headers=outsider).status_code == 404
    assert client.get(f"/enquiries/{enquiry}", headers=outsider).status_code == 404


def test_call_links_use_the_jaas_app_id_when_configured(monkeypatch):
    monkeypatch.setattr(get_settings(), "jitsi_domain", "8x8.vc")
    monkeypatch.setattr(get_settings(), "jitsi_app_id", "vpaas-magic-cookie-123/")
    assert meetings.meeting_url("SymbioMatch-deal-9-abc") == "https://8x8.vc/vpaas-magic-cookie-123/SymbioMatch-deal-9-abc"
    assert meetings.call_prefix(9) == "https://8x8.vc/vpaas-magic-cookie-123/SymbioMatch-deal-9-"
    monkeypatch.setattr(get_settings(), "jitsi_domain", "meet.jit.si")
    monkeypatch.setattr(get_settings(), "jitsi_app_id", None)
    assert meetings.call_prefix(9) == "https://meet.jit.si/SymbioMatch-deal-9-"


def test_join_link_is_plain_without_jaas(client, db, no_osrm):
    buyer, supplier, enquiry = open_enquiry(client, db, "call5")
    started = client.post(f"/enquiries/{enquiry}/call", headers=buyer).json()
    joined = client.get(f"/enquiries/{enquiry}/call", headers=supplier).json()
    assert joined == started  # same room, same plain link, and no new chat message
    assert "jwt=" not in joined["url"]


def test_jaas_join_link_carries_a_moderator_token_for_this_room(client, db, no_osrm, monkeypatch, tmp_path):
    import jwt
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    key_file = tmp_path / "jaas.pem"
    key_file.write_bytes(pem)
    settings = get_settings()
    monkeypatch.setattr(settings, "jitsi_domain", "8x8.vc")
    monkeypatch.setattr(settings, "jitsi_app_id", "vpaas-magic-cookie-test")
    monkeypatch.setattr(settings, "jitsi_jaas_key_id", "vpaas-magic-cookie-test/keyid1")
    monkeypatch.setattr(settings, "jitsi_jaas_private_key_path", str(key_file))

    buyer, supplier, enquiry = open_enquiry(client, db, "call6")
    room = client.post(f"/enquiries/{enquiry}/call", headers=buyer).json()["room_name"]
    link = client.get(f"/enquiries/{enquiry}/call", headers=supplier).json()["url"]
    base, _, token = link.partition("?jwt=")
    assert base == f"https://8x8.vc/vpaas-magic-cookie-test/{room}"
    header = jwt.get_unverified_header(token)
    assert header["kid"] == "vpaas-magic-cookie-test/keyid1" and header["alg"] == "RS256"
    claims = jwt.decode(token, key.public_key(), algorithms=["RS256"], audience="jitsi", issuer="chat")
    assert claims["room"] == room and claims["sub"] == "vpaas-magic-cookie-test"
    assert claims["context"]["user"]["moderator"] == "true" and claims["context"]["user"]["name"] == "Supplier Test Pvt Ltd"
    assert claims["exp"] - claims["nbf"] <= 2 * 60 * 60 + 10


def test_join_opens_a_meeting_room_only_when_it_belongs_to_the_deal(client, db, no_osrm):
    from datetime import UTC, datetime, timedelta

    buyer, supplier, enquiry = open_enquiry(client, db, "call8")
    soon = (datetime.now(UTC) + timedelta(days=1)).replace(microsecond=0).isoformat()
    meeting = client.post(f"/enquiries/{enquiry}/meetings", json={"scheduled_at": soon, "duration_minutes": 30}, headers=buyer)
    assert meeting.status_code == 201, meeting.text
    room = client.get(f"/enquiries/{enquiry}", headers=buyer).json()["meetings"][0]["room_name"]
    opened = client.get(f"/enquiries/{enquiry}/call", params={"room": room}, headers=supplier).json()
    assert opened["room_name"] == room  # the meeting's own room, not the call room
    assert client.get(f"/enquiries/{enquiry}/call", params={"room": "SymbioMatch-deal-999-x"}, headers=supplier).status_code == 404


def test_outsider_cannot_open_the_call_link(client, db, no_osrm):
    _, _, enquiry = open_enquiry(client, db, "call7")
    outsider = signup(client, "supplier", "call-outsider2@example.com")
    assert client.get(f"/enquiries/{enquiry}/call", headers=outsider).status_code == 404

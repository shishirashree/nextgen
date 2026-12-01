"""P17: FAQ from content/faq.json and support tickets (own tickets only; admins resolve)."""
from sqlalchemy import select

from app.models import TicketCategory, TicketStatus, User, UserRole
from app.schemas.support import TicketIn
from app.services import support
from app.services.assistant import OwnData, allowed_href
from tests.test_listings import signup
from tests.test_public_profiles import _admin_token


def test_faq_file_is_valid_and_filtered_by_role():
    items = support.load_faq()
    assert len(items) >= 15 and len({i.id for i in items}) == len(items)
    supplier = {i.id for i in support.faq_for(UserRole.supplier)}
    buyer = {i.id for i in support.faq_for(UserRole.buyer)}
    assert "add-listing" in supplier and "add-listing" not in buyer
    assert "post-requirement" in buyer and "post-requirement" not in supplier
    assert {"hidden-contacts", "fees", "hazardous", "privacy"} <= supplier & buyer


def test_every_faq_link_is_a_real_route_for_its_audience():
    for item in support.load_faq():
        roles = [UserRole.supplier, UserRole.buyer] if item.audience == "both" else [UserRole(item.audience)]
        for link in item.links:
            for role in roles:
                assert allowed_href(link.href, role, OwnData()), (item.id, link.href, role)


def test_ticket_service(db, client):
    signup(client, "buyer", "t0@example.com")
    user = db.scalar(select(User).where(User.email == "t0@example.com"))
    ticket = support.create_ticket(db, user, TicketIn(category=TicketCategory.bug, subject=" Map blank ", message="The map does not load."))
    assert ticket.status == TicketStatus.open and ticket.subject == "Map blank"
    assert [t.id for t in support.my_tickets(db, user)] == [ticket.id]
    assert support.resolve_ticket(db, ticket.id).status == TicketStatus.resolved
    assert [t.id for t in support.all_tickets(db, TicketStatus.resolved)] == [ticket.id]
    assert support.all_tickets(db, TicketStatus.open) == []


def test_ticket_access_by_role(client, db):
    buyer = signup(client, "buyer", "tb@example.com")
    supplier = signup(client, "supplier", "ts@example.com")
    body = {"category": "listing", "subject": "Cannot publish", "message": "The publish button does nothing."}

    r = client.post("/support/tickets", json=body, headers=supplier)
    assert r.status_code == 201 and r.json()["status"] == "open"
    tid = r.json()["id"]
    assert client.post("/support/tickets", json={**body, "category": "billing"}, headers=buyer).status_code == 422

    # Users see only their own tickets.
    assert [t["id"] for t in client.get("/support/tickets", headers=supplier).json()] == [tid]
    assert client.get("/support/tickets", headers=buyer).json() == []

    # Only admins list all tickets and resolve them.
    assert client.get("/admin/support/tickets", headers=buyer).status_code == 403
    assert client.post(f"/admin/support/tickets/{tid}/resolve", headers=supplier).status_code == 403
    assert client.get("/support/tickets").status_code == 401

    admin = {"Authorization": f"Bearer {_admin_token(client, db)}"}
    rows = client.get("/admin/support/tickets?status=open", headers=admin).json()
    assert [(t["id"], t["user_email"], t["user_role"]) for t in rows] == [(tid, "ts@example.com", "supplier")]
    assert client.post("/support/tickets", json=body, headers=admin).status_code == 403
    assert client.post(f"/admin/support/tickets/{tid}/resolve", headers=admin).json()["status"] == "resolved"
    assert client.post("/admin/support/tickets/999999/resolve", headers=admin).status_code == 404
    assert client.get("/support/tickets", headers=supplier).json()[0]["status"] == "resolved"


def test_faq_endpoint_by_role(client):
    buyer = signup(client, "buyer", "fb@example.com")
    ids = {i["id"] for i in client.get("/help/faq", headers=buyer).json()}
    assert "post-requirement" in ids and "add-listing" not in ids

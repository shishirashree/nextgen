"""Help centre: the FAQ from content/faq.json and support tickets.

Users see only their own tickets; admins see all tickets and resolve them.
"""
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import SupportTicket, TicketStatus, User, UserRole
from ..schemas.support import AdminTicketOut, FaqFile, FaqItem, TicketIn
from .errors import ServiceError

FAQ_PATH = Path(__file__).resolve().parents[3] / "content" / "faq.json"
ADMIN_LIMIT = 200


@lru_cache
def load_faq(path: Path = FAQ_PATH) -> tuple[FaqItem, ...]:
    return tuple(FaqFile.model_validate_json(path.read_text(encoding="utf-8")).items)


def faq_for(role: UserRole) -> list[FaqItem]:
    """FAQ items for this role: its own items plus those tagged "both"."""
    return [item for item in load_faq() if item.audience in ("both", role.value)]


def create_ticket(db: Session, user: User, data: TicketIn) -> SupportTicket:
    ticket = SupportTicket(user_id=user.id, category=data.category, subject=data.subject.strip(), message=data.message.strip())
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return ticket


def my_tickets(db: Session, user: User) -> list[SupportTicket]:
    return list(db.scalars(select(SupportTicket).where(SupportTicket.user_id == user.id).order_by(SupportTicket.id.desc())))


def all_tickets(db: Session, status: TicketStatus | None = None) -> list[AdminTicketOut]:
    query = select(SupportTicket).options(selectinload(SupportTicket.user).selectinload(User.company))
    if status is not None:
        query = query.where(SupportTicket.status == status)
    tickets = db.scalars(query.order_by(SupportTicket.status, SupportTicket.id.desc()).limit(ADMIN_LIMIT))
    return [
        AdminTicketOut(
            id=t.id,
            category=t.category,
            subject=t.subject,
            message=t.message,
            status=t.status,
            created_at=t.created_at,
            user_email=t.user.email,
            user_role=t.user.role.value,
            company_name=t.user.company.name if t.user.company else None,
        )
        for t in tickets
    ]


def resolve_ticket(db: Session, ticket_id: int) -> SupportTicket:
    ticket = db.get(SupportTicket, ticket_id)
    if ticket is None:
        raise ServiceError(404, "Ticket not found.")
    ticket.status = TicketStatus.resolved
    db.commit()
    db.refresh(ticket)
    return ticket

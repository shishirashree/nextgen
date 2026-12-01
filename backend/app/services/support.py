"""Help centre: the FAQ from content/faq.json, support tickets and callback requests.

Users see only their own tickets; admins see all tickets and resolve them. Anyone, logged in or not,
can request a callback; admins see those in a separate queue and mark them called.
"""
from collections import deque
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import SupportTicket, TicketCategory, TicketStatus, User, UserRole
from ..schemas.support import AdminQueue, AdminTicketOut, CallbackIn, FaqFile, FaqItem, TicketIn
from .errors import ServiceError

FAQ_PATH = Path(__file__).resolve().parents[3] / "content" / "faq.json"
ADMIN_LIMIT = 200
CALLBACK_LIMIT = 5  # callback requests per person (user, or IP address when not logged in) per hour
CALLBACK_WINDOW = timedelta(hours=1)
TRACKED_LIMIT = 10_000

_callbacks: dict[str, deque[datetime]] = {}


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


def take_callback_slot(who: str, now: datetime | None = None) -> None:
    """In-memory sliding window, per backend process. Raises 429 after 5 requests in an hour."""
    now = now or datetime.now(UTC)
    if len(_callbacks) > TRACKED_LIMIT:
        _callbacks.clear()
    sent = _callbacks.setdefault(who, deque())
    while sent and now - sent[0] >= CALLBACK_WINDOW:
        sent.popleft()
    if len(sent) >= CALLBACK_LIMIT:
        raise ServiceError(429, "You have already asked for several callbacks this hour. Our team will call you; please try again later.")
    sent.append(now)


def create_callback(db: Session, user: User | None, data: CallbackIn, who: str) -> SupportTicket:
    take_callback_slot(f"user:{user.id}" if user else f"ip:{who}")
    ticket = SupportTicket(
        user_id=user.id if user else None,
        category=TicketCategory.callback,
        subject=data.topic,
        message="",
        contact_name=data.name,
        phone=data.phone,
        preferred_language=data.preferred_language,
        preferred_time=data.preferred_time,
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return ticket


def my_tickets(db: Session, user: User) -> list[SupportTicket]:
    return list(db.scalars(select(SupportTicket).where(SupportTicket.user_id == user.id).order_by(SupportTicket.id.desc())))


def all_tickets(db: Session, status: TicketStatus | None = None, queue: AdminQueue = "tickets") -> list[AdminTicketOut]:
    """Support tickets, or the callback queue."""
    query = select(SupportTicket).options(selectinload(SupportTicket.user).selectinload(User.company))
    is_callback = SupportTicket.category == TicketCategory.callback
    query = query.where(is_callback if queue == "callbacks" else ~is_callback)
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
            user_email=t.user.email if t.user else None,
            user_role=t.user.role.value if t.user else None,
            company_name=t.user.company.name if t.user and t.user.company else None,
            contact_name=t.contact_name,
            phone=t.phone,
            preferred_language=t.preferred_language,
            preferred_time=t.preferred_time,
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

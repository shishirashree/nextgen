from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import TicketStatus, User
from ..schemas.support import AdminTicketOut, FaqItem, TicketIn, TicketOut
from ..services import support
from ..services.errors import ServiceError

router = APIRouter(tags=["help"])
member = require_role("supplier", "buyer")
admin = require_role("admin")


@router.get("/help/faq", response_model=list[FaqItem])
def faq(user: User = Depends(member)) -> list[FaqItem]:
    """FAQ items for your role (supplier or buyer) plus those for everyone."""
    return support.faq_for(user.role)


@router.post("/support/tickets", response_model=TicketOut, status_code=201)
def create_ticket(data: TicketIn, user: User = Depends(member), db: Session = Depends(get_db)) -> TicketOut:
    return TicketOut.model_validate(support.create_ticket(db, user, data))


@router.get("/support/tickets", response_model=list[TicketOut])
def my_tickets(user: User = Depends(member), db: Session = Depends(get_db)) -> list[TicketOut]:
    """Your own support tickets, newest first."""
    return [TicketOut.model_validate(t) for t in support.my_tickets(db, user)]


@router.get("/admin/support/tickets", response_model=list[AdminTicketOut])
def all_tickets(status: TicketStatus | None = None, _: User = Depends(admin), db: Session = Depends(get_db)) -> list[AdminTicketOut]:
    return support.all_tickets(db, status)


@router.post("/admin/support/tickets/{ticket_id}/resolve", response_model=TicketOut)
def resolve_ticket(ticket_id: int, _: User = Depends(admin), db: Session = Depends(get_db)) -> TicketOut:
    try:
        return TicketOut.model_validate(support.resolve_ticket(db, ticket_id))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

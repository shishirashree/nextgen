from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_optional_user, require_role
from ..models import TicketStatus, User
from ..schemas.support import AdminQueue, AdminTicketOut, CallbackIn, CallbackOut, FaqItem, TicketIn, TicketOut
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


@router.post("/callbacks", response_model=CallbackOut, status_code=201)
def request_callback(
    data: CallbackIn, request: Request, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)
) -> CallbackOut:
    """"Request a callback", logged in or not. At most 5 an hour per person."""
    try:
        return CallbackOut.model_validate(support.create_callback(db, user, data, request.client.host if request.client else "unknown"))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/admin/support/tickets", response_model=list[AdminTicketOut])
def all_tickets(
    status: TicketStatus | None = None, queue: AdminQueue = "tickets", _: User = Depends(admin), db: Session = Depends(get_db)
) -> list[AdminTicketOut]:
    """`queue=callbacks` lists callback requests; the default lists support tickets."""
    return support.all_tickets(db, status, queue)


@router.post("/admin/support/tickets/{ticket_id}/resolve", response_model=TicketOut)
def resolve_ticket(ticket_id: int, _: User = Depends(admin), db: Session = Depends(get_db)) -> TicketOut:
    try:
        return TicketOut.model_validate(support.resolve_ticket(db, ticket_id))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect, status
from fastapi.responses import FileResponse, Response
from pydantic import ValidationError
from sqlalchemy.orm import Session, sessionmaker

from ..config import get_settings
from ..db import get_db, get_session_factory
from ..deps import COOKIE_NAME, require_role
from ..models import EnquiryStatus, Message, User
from ..schemas.deals import (
    CallOut,
    DealSummaryItem,
    DealTerms,
    EnquiryDetail,
    EnquirySummary,
    MeetingIn,
    MessageOut,
    QuoteIn,
    RatingIn,
    SocketIn,
    StatusIn,
)
from ..services import chat, deals, meetings
from ..services.auth import AuthError, bearer_token, user_from_token
from ..services.errors import ServiceError
from ..services.realtime import hub

router = APIRouter(tags=["deals"])
party = require_role("supplier", "buyer")


def _fail(e: ServiceError) -> HTTPException:
    return HTTPException(e.status_code, e.detail)


def _publish(user: User, message: Message, db: Session, enquiry_id: int) -> None:
    enquiry, _ = deals.get_party(db, user, enquiry_id)
    payload = {"type": "message", "message": chat.message_out(message, enquiry, user.company_id).model_dump(mode="json")}
    hub.broadcast_from_thread(enquiry_id, payload)


def _after(db: Session, user: User, enquiry_id: int, message: Message) -> EnquiryDetail:
    """Push the system note to both parties live and return the updated deal room."""
    _publish(user, message, db, enquiry_id)
    return deals.enquiry_detail(db, user, enquiry_id)


@router.get("/enquiries", response_model=list[EnquirySummary])
def list_enquiries(user: User = Depends(party), db: Session = Depends(get_db)) -> list[EnquirySummary]:
    return deals.list_enquiries(db, user)


@router.get("/enquiries/{enquiry_id}", response_model=EnquiryDetail)
def enquiry_detail(enquiry_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return deals.enquiry_detail(db, user, enquiry_id)
    except ServiceError as e:
        raise _fail(e)


@router.get("/enquiries/{enquiry_id}/messages", response_model=list[MessageOut])
def messages(enquiry_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> list[MessageOut]:
    """Chat history, oldest first. Marks it read."""
    try:
        enquiry, _ = deals.get_party(db, user, enquiry_id)
    except ServiceError as e:
        raise _fail(e)
    return chat.history(db, user, enquiry)


@router.post("/enquiries/{enquiry_id}/attachments", response_model=MessageOut, status_code=201)
async def share_file(
    enquiry_id: int,
    file: UploadFile = File(...),
    note: str | None = Form(default=None),
    user: User = Depends(party),
    db: Session = Depends(get_db),
) -> MessageOut:
    try:
        enquiry, _ = deals.get_party(db, user, enquiry_id)
        message = chat.post_attachment(db, user, enquiry, file.filename or "", await file.read(), note)
    except ServiceError as e:
        raise _fail(e)
    out = chat.message_out(message, enquiry, user.company_id)
    await hub.broadcast(enquiry_id, {"type": "message", "message": out.model_dump(mode="json")})
    return out


@router.get("/enquiries/{enquiry_id}/attachments/{message_id}")
def download_file(enquiry_id: int, message_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> FileResponse:
    try:
        enquiry, _ = deals.get_party(db, user, enquiry_id)
        path, name = chat.attachment(db, enquiry, message_id)
    except ServiceError as e:
        raise _fail(e)
    return FileResponse(path, filename=name, content_disposition_type="inline" if path.suffix.lower() == ".pdf" else "attachment")


@router.post("/enquiries/{enquiry_id}/quotes", response_model=EnquiryDetail, status_code=201)
def send_quote(enquiry_id: int, body: QuoteIn, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.send_quote(db, user, enquiry_id, body))
    except ServiceError as e:
        raise _fail(e)


@router.post("/enquiries/{enquiry_id}/quotes/{quote_id}/{answer}", response_model=EnquiryDetail)
def answer_quote(
    enquiry_id: int, quote_id: int, answer: Literal["accept", "reject"], user: User = Depends(party), db: Session = Depends(get_db)
) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.answer_quote(db, user, enquiry_id, quote_id, answer == "accept"))
    except ServiceError as e:
        raise _fail(e)


@router.post("/enquiries/{enquiry_id}/status", response_model=EnquiryDetail)
def change_status(enquiry_id: int, body: StatusIn, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.change_status(db, user, enquiry_id, EnquiryStatus(body.status), body.note))
    except ServiceError as e:
        raise _fail(e)


@router.get("/enquiries/{enquiry_id}/call", response_model=CallOut)
def join_call(
    enquiry_id: int,
    room: str | None = Query(default=None, max_length=200),
    user: User = Depends(party),
    db: Session = Depends(get_db),
) -> CallOut:
    """Opens the deal's call room (or one of its meetings, by room name) for this user. Posts no chat message."""
    try:
        enquiry, side = deals.get_party(db, user, enquiry_id)
        company = enquiry.buyer_company if side == "buyer" else enquiry.supplier_company
        return meetings.join(db, enquiry, company.name, room)
    except ServiceError as e:
        raise _fail(e)


@router.post("/enquiries/{enquiry_id}/call", response_model=CallOut, status_code=201)
def start_call(enquiry_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> CallOut:
    try:
        enquiry, side = deals.get_party(db, user, enquiry_id)
        call, message = meetings.start_call(db, user, enquiry, side)
    except ServiceError as e:
        raise _fail(e)
    _publish(user, message, db, enquiry_id)
    return call


@router.post("/enquiries/{enquiry_id}/meetings", response_model=EnquiryDetail, status_code=201)
def schedule_meeting(enquiry_id: int, body: MeetingIn, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        enquiry, side = deals.get_party(db, user, enquiry_id)
        return _after(db, user, enquiry_id, meetings.schedule_meeting(db, user, enquiry, side, body))
    except ServiceError as e:
        raise _fail(e)


@router.get("/enquiries/{enquiry_id}/meetings/{meeting_id}/ics")
def meeting_calendar_file(enquiry_id: int, meeting_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> Response:
    try:
        enquiry, _ = deals.get_party(db, user, enquiry_id)
        meeting = meetings.get_meeting(db, enquiry, meeting_id)
    except ServiceError as e:
        raise _fail(e)
    return Response(
        meetings.enquiry_meeting_ics(enquiry, meeting),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="symbiomatch-meeting-{meeting.id}.ics"'},
    )


@router.post("/enquiries/{enquiry_id}/deal", response_model=EnquiryDetail, status_code=201)
def create_deal(enquiry_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.create_deal(db, user, enquiry_id))
    except ServiceError as e:
        raise _fail(e)


@router.put("/enquiries/{enquiry_id}/deal", response_model=EnquiryDetail)
def update_deal(enquiry_id: int, body: DealTerms, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.update_deal(db, user, enquiry_id, body))
    except ServiceError as e:
        raise _fail(e)


@router.post("/enquiries/{enquiry_id}/deal/accept", response_model=EnquiryDetail)
def accept_deal(enquiry_id: int, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.accept_deal(db, user, enquiry_id))
    except ServiceError as e:
        raise _fail(e)


@router.post("/enquiries/{enquiry_id}/ratings", response_model=EnquiryDetail, status_code=201)
def rate(enquiry_id: int, body: RatingIn, user: User = Depends(party), db: Session = Depends(get_db)) -> EnquiryDetail:
    try:
        return _after(db, user, enquiry_id, deals.rate(db, user, enquiry_id, body))
    except ServiceError as e:
        raise _fail(e)


@router.get("/deals", response_model=list[DealSummaryItem])
def list_deals(user: User = Depends(party), db: Session = Depends(get_db)) -> list[DealSummaryItem]:
    return deals.list_deals(db, user)


def _allowed_origin(origin: str | None) -> bool:
    """Browsers always send Origin on a socket; refuse other sites riding on the login cookie."""
    if origin is None:
        return True
    allowed = {o.strip().rstrip("/") for o in get_settings().cors_origins.split(",") if o.strip()}
    return origin.rstrip("/") in allowed


@router.websocket("/ws/enquiries/{enquiry_id}")
async def chat_socket(websocket: WebSocket, enquiry_id: int, sessions: sessionmaker[Session] = Depends(get_session_factory)) -> None:
    """Live chat for the two companies in an enquiry. Auth is the JWT (cookie or Authorization header) on connect."""
    if not _allowed_origin(websocket.headers.get("origin")):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Origin not allowed.")
        return
    try:
        with sessions() as db:
            token = bearer_token(websocket.headers.get("authorization"), websocket.cookies.get(COOKIE_NAME))
            user = user_from_token(db, token)
            if user.role.value not in ("supplier", "buyer"):
                raise ServiceError(403, "Only the buyer and supplier can join this chat.")
            enquiry, _ = deals.get_party(db, user, enquiry_id)
    except (AuthError, ServiceError) as e:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason=e.detail)
        return

    await websocket.accept()
    hub.join(enquiry_id, websocket)
    try:
        while True:
            try:
                incoming = SocketIn.model_validate(await websocket.receive_json())
            except (ValueError, ValidationError):
                await websocket.send_json({"type": "error", "detail": "Message could not be read."})
                continue
            if incoming.type == "read" and incoming.message_id is not None:
                with sessions() as db:
                    chat.mark_read(db, user, enquiry_id, incoming.message_id)
            elif incoming.type == "message":
                try:
                    with sessions() as db:
                        message = chat.post_message(db, user, enquiry, incoming.body or "")
                except ServiceError as e:
                    await websocket.send_json({"type": "error", "detail": e.detail})
                    continue
                out = chat.message_out(message, enquiry, user.company_id)
                await hub.broadcast(enquiry_id, {"type": "message", "message": out.model_dump(mode="json")})
    except WebSocketDisconnect:
        pass
    finally:
        hub.leave(enquiry_id, websocket)

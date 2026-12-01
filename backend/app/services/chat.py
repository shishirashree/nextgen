"""Deal-room chat: messages, shared files and unread markers. Only the two companies in an enquiry take part."""
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..models import Enquiry, EnquiryRead, Message, User
from ..schemas.deals import MessageOut, Side
from . import uploads
from .errors import ServiceError

ATTACHMENT_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt"}
MAX_BODY = 5000


def side_of(enquiry: Enquiry, company_id: int | None) -> Side | None:
    if company_id == enquiry.buyer_company_id:
        return "buyer"
    if company_id == enquiry.supplier_company_id:
        return "supplier"
    return None


def message_out(message: Message, enquiry: Enquiry, sender_company_id: int | None) -> MessageOut:
    return MessageOut(
        id=message.id,
        enquiry_id=message.enquiry_id,
        sender_user_id=message.sender_user_id,
        sender_side=side_of(enquiry, sender_company_id),
        body=message.body,
        is_system=message.is_system,
        attachment_name=message.attachment_name,
        created_at=message.created_at,
    )


def _save(db: Session, message: Message, user: User) -> Message:
    db.add(message)
    db.commit()
    db.refresh(message)
    mark_read(db, user, message.enquiry_id, message.id)  # your own message is never unread for you
    return message


def post_message(db: Session, user: User, enquiry: Enquiry, body: str) -> Message:
    text = body.strip()
    if not text:
        raise ServiceError(422, "Type a message first.")
    if len(text) > MAX_BODY:
        raise ServiceError(422, f"Messages can be up to {MAX_BODY} characters.")
    return _save(db, Message(enquiry_id=enquiry.id, sender_user_id=user.id, body=text), user)


def post_system(db: Session, user: User, enquiry: Enquiry, body: str) -> Message:
    """A note about something that happened in the deal (quote sent, meeting scheduled, …)."""
    return _save(db, Message(enquiry_id=enquiry.id, sender_user_id=user.id, body=body, is_system=True), user)


def post_attachment(db: Session, user: User, enquiry: Enquiry, filename: str, data: bytes, note: str | None) -> Message:
    name = Path(filename or "").name
    if Path(name).suffix.lower() not in ATTACHMENT_SUFFIXES:
        raise ServiceError(415, "Share a PDF, image, Word, Excel, CSV or text file.")
    uploads.check_size(data)
    path = uploads.save_upload(name, data)
    text = (note or "").strip()[:MAX_BODY] or f"Shared a file: {name}"
    message = Message(enquiry_id=enquiry.id, sender_user_id=user.id, body=text, attachment_path=path, attachment_name=name[:255])
    return _save(db, message, user)


def attachment(db: Session, enquiry: Enquiry, message_id: int) -> tuple[Path, str]:
    message = db.get(Message, message_id)
    if message is None or message.enquiry_id != enquiry.id or not message.attachment_path:
        raise ServiceError(404, "File not found.")
    return uploads.resolve(message.attachment_path), message.attachment_name or Path(message.attachment_path).name


def history(db: Session, user: User, enquiry: Enquiry) -> list[MessageOut]:
    """All messages, oldest first. Loading them marks them read."""
    rows = db.execute(
        select(Message, User.company_id)
        .join(User, User.id == Message.sender_user_id)
        .where(Message.enquiry_id == enquiry.id)
        .order_by(Message.id)
    ).all()
    if rows:
        mark_read(db, user, enquiry.id, rows[-1][0].id)
    return [message_out(m, enquiry, company_id) for m, company_id in rows]


def mark_read(db: Session, user: User, enquiry_id: int, message_id: int) -> None:
    stmt = insert(EnquiryRead).values(enquiry_id=enquiry_id, user_id=user.id, last_read_message_id=message_id)
    stmt = stmt.on_conflict_do_update(
        index_elements=[EnquiryRead.enquiry_id, EnquiryRead.user_id],
        set_={"last_read_message_id": func.greatest(EnquiryRead.last_read_message_id, stmt.excluded.last_read_message_id)},
    )
    db.execute(stmt)
    db.commit()


def unread_counts(db: Session, user: User, enquiry_ids: list[int]) -> dict[int, int]:
    """Messages from anyone else that this user hasn't seen, per enquiry."""
    if not enquiry_ids:
        return {}
    seen = (
        select(EnquiryRead.last_read_message_id)
        .where(EnquiryRead.enquiry_id == Message.enquiry_id, EnquiryRead.user_id == user.id)
        .scalar_subquery()
    )
    rows = db.execute(
        select(Message.enquiry_id, func.count(Message.id))
        .where(Message.enquiry_id.in_(enquiry_ids), Message.sender_user_id != user.id, Message.id > func.coalesce(seen, 0))
        .group_by(Message.enquiry_id)
    ).all()
    return {enquiry_id: count for enquiry_id, count in rows}


def last_messages(db: Session, enquiry_ids: list[int]) -> dict[int, Message]:
    if not enquiry_ids:
        return {}
    latest = select(func.max(Message.id)).where(Message.enquiry_id.in_(enquiry_ids)).group_by(Message.enquiry_id)
    return {m.enquiry_id: m for m in db.scalars(select(Message).where(Message.id.in_(latest)))}

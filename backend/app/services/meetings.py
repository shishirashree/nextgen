"""Calls and scheduled meetings in the deal room. Video/voice is Jitsi (JITSI_DOMAIN); we only make room names and links."""
import secrets
from datetime import UTC, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Enquiry, Meeting, Message, User
from ..schemas.deals import CallOut, MeetingIn, Side
from . import chat
from .errors import ServiceError

IST = timezone(timedelta(hours=5, minutes=30), "IST")  # the marketplace serves Mysuru and Bengaluru


def room_name(enquiry_id: int) -> str:
    """Unguessable, so only people given the link can join."""
    return f"SymbioMatch-deal-{enquiry_id}-{secrets.token_hex(8)}"


def meeting_url(room: str) -> str:
    domain = get_settings().jitsi_domain.strip().rstrip("/")
    base = domain if domain.startswith(("http://", "https://")) else f"https://{domain}"
    return f"{base}/{room}"


def start_call(db: Session, user: User, enquiry: Enquiry, side: Side) -> tuple[CallOut, Message]:
    room = room_name(enquiry.id)
    url = meeting_url(room)
    message = chat.post_system(db, user, enquiry, f"The {side} started a call. Join: {url}")
    return CallOut(room_name=room, url=url), message


def when_text(at: datetime) -> str:
    return at.astimezone(IST).strftime("%a %d %b %Y, %I:%M %p IST")


def schedule_meeting(db: Session, user: User, enquiry: Enquiry, side: Side, data: MeetingIn, now: datetime | None = None) -> Message:
    if data.scheduled_at <= (now or datetime.now(UTC)):
        raise ServiceError(422, "Pick a meeting time in the future.")
    meeting = Meeting(
        enquiry_id=enquiry.id,
        scheduled_at=data.scheduled_at,
        duration_minutes=data.duration_minutes,
        room_name=room_name(enquiry.id),
        created_by=user.id,
    )
    db.add(meeting)
    db.flush()
    body = (
        f"The {side} scheduled a meeting for {when_text(data.scheduled_at)} ({data.duration_minutes} min). "
        f"Link: {meeting_url(meeting.room_name)}"
    )
    return chat.post_system(db, user, enquiry, body)


def get_meeting(db: Session, enquiry: Enquiry, meeting_id: int) -> Meeting:
    meeting = db.get(Meeting, meeting_id)
    if meeting is None or meeting.enquiry_id != enquiry.id:
        raise ServiceError(404, "Meeting not found.")
    return meeting


# --- iCalendar (RFC 5545) -------------------------------------------------------


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r\n", "\\n").replace("\n", "\\n")


def _fold(line: str) -> str:
    """Lines longer than 75 octets continue on the next line after a space."""
    out: list[str] = []
    current = b""
    for ch in line:
        encoded = ch.encode()
        limit = 75 if not out else 74
        if len(current) + len(encoded) > limit:
            out.append(current.decode())
            current = b""
        current += encoded
    out.append(current.decode())
    return "\r\n ".join(out)


def _utc(at: datetime) -> str:
    return at.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def meeting_ics(meeting: Meeting, title: str, description: str, now: datetime | None = None) -> str:
    url = meeting_url(meeting.room_name)
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SymbioMatch//Deal room//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:meeting-{meeting.id}-{meeting.room_name}@symbiomatch",
        f"DTSTAMP:{_utc(now or datetime.now(UTC))}",
        f"DTSTART:{_utc(meeting.scheduled_at)}",
        f"DTEND:{_utc(meeting.scheduled_at + timedelta(minutes=meeting.duration_minutes))}",
        f"SUMMARY:{_escape(title)}",
        "DESCRIPTION:" + _escape(description + "\nJoin the call: " + url),
        f"LOCATION:{_escape(url)}",
        f"URL:{url}",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "".join(_fold(line) + "\r\n" for line in lines)


def enquiry_meeting_ics(enquiry: Enquiry, meeting: Meeting) -> str:
    title = f"SymbioMatch: {enquiry.listing.material.name} — {enquiry.buyer_company.name} & {enquiry.supplier_company.name}"
    description = f"Deal room call about {enquiry.listing.title}. Meeting link is a Jitsi video/voice room."
    return meeting_ics(meeting, title, description)

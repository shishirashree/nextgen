"""Calls and scheduled meetings in the deal room. Video/voice is Jitsi (JITSI_DOMAIN); we only make room names and links."""
import secrets
import time
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import jwt
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Enquiry, Meeting, Message, User
from ..schemas.deals import CallOut, MeetingIn, Side
from . import chat
from .errors import ServiceError

IST = timezone(timedelta(hours=5, minutes=30), "IST")  # the marketplace serves Mysuru and Bengaluru


def room_name(enquiry_id: int) -> str:
    """A scheduled meeting's own room: unguessable, and stored on the meeting so both companies get the same link."""
    return f"SymbioMatch-deal-{enquiry_id}-{secrets.token_hex(8)}"


def call_room(enquiry: Enquiry) -> str:
    """The deal's one call room: the enquiry id plus a random secret kept on the enquiry. Every call uses it."""
    if not enquiry.call_secret:
        enquiry.call_secret = secrets.token_hex(16)
    return f"SymbioMatch-deal-{enquiry.id}-{enquiry.call_secret}"


def _jitsi_base() -> str:
    settings = get_settings()
    domain = settings.jitsi_domain.strip().rstrip("/")
    base = domain if domain.startswith(("http://", "https://")) else f"https://{domain}"
    app_id = (settings.jitsi_app_id or "").strip().strip("/")
    return f"{base}/{app_id}" if app_id else base


def meeting_url(room: str) -> str:
    return f"{_jitsi_base()}/{room}"


def call_prefix(enquiry_id: int) -> str:
    """Every call link for this deal starts with this (the chat's Join button matches on it)."""
    return f"{_jitsi_base()}/SymbioMatch-deal-{enquiry_id}-"


def _jaas_token(room: str, name: str) -> str | None:
    """A JaaS token for one person in one room. None unless the JaaS settings are complete (meet.jit.si needs none)."""
    s = get_settings()
    if not (s.jitsi_app_id and s.jitsi_jaas_key_id and s.jitsi_jaas_private_key_path):
        return None
    key = Path(s.jitsi_jaas_private_key_path).read_text()
    now = int(time.time())
    payload = {
        "aud": "jitsi",
        "iss": "chat",
        "sub": s.jitsi_app_id.strip().strip("/"),
        "room": room,
        "iat": now,
        "nbf": now - 10,
        "exp": now + 2 * 60 * 60,
        "context": {"user": {"name": name, "moderator": "true"}, "features": {"recording": "false", "livestreaming": "false"}},
    }
    return jwt.encode(payload, key, algorithm="RS256", headers={"kid": s.jitsi_jaas_key_id, "typ": "JWT"})


def join(db: Session, enquiry: Enquiry, company_name: str, room: str | None = None) -> CallOut:
    """The link for one person to open a room now: the deal's call room, or one of its scheduled meetings.
    Starts no chat message. Carries this person's JaaS token when configured."""
    call = call_room(enquiry)
    db.commit()  # keeps a newly made room secret
    if room is None or room == call:
        room = call
    else:
        known = db.query(Meeting).filter(Meeting.enquiry_id == enquiry.id, Meeting.room_name == room).first()
        if known is None:
            raise ServiceError(404, "Call not found.")
    url = meeting_url(room)
    token = _jaas_token(room, company_name)
    return CallOut(room_name=room, url=f"{url}?jwt={token}" if token else url)


def start_call(db: Session, user: User, enquiry: Enquiry, side: Side) -> tuple[CallOut, Message]:
    room = call_room(enquiry)
    url = meeting_url(room)
    message = chat.post_system(db, user, enquiry, f"The {side} started a call. Join: {url}")  # commits the new secret too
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

"""SymbioGuide: the in-app help chatbot (code.md §9 Chatbot rules).

- It answers only from content/faq.json and the user's own account data (counts, their own items, the page they are on).
- Material safety/compatibility, legal and price questions are refused here, before any LLM call.
- It never acts. It only returns link buttons, and every href is checked against the app's real routes
  and the user's own ids; anything else is dropped.
- Replies are cut to 120 words and written in the selected language (en/kn/hi).
- 20 messages per user per hour. Chat history lives in the browser session only; nothing is stored here.
"""
import json
import logging
import math
import re
from collections import deque
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import parse_qs, urlsplit

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import Enquiry, Facility, Listing, Requirement, User, UserRole
from ..schemas.assistant import Action, ChatIn, ChatOut, ChatTurn, Language, LLMChatReply
from . import dashboard, support
from .errors import ServiceError
from .llm import LLMError, call_llm_json

log = logging.getLogger(__name__)

RATE_LIMIT = 20
RATE_WINDOW = timedelta(hours=1)
MAX_WORDS = 120
MAX_ACTIONS = 3
MAX_LABEL = 40
HISTORY_TURNS = 6
RECENT_ITEMS = 5
TRACKED_USERS_LIMIT = 10_000

Topic = Literal["safety", "legal", "price"]

# --- Refusals (checked before the LLM is called) ---------------------------------------------

_SAFETY = re.compile(
    r"\b(safe|unsafe|safety|toxic|toxicity|harmful|compatib\w*|suitab\w*)\b|\bwill (it|this) work\b|\bcan (i|we) use (it|this)\b"
    r"|सुरक्षित|अनुकूल|ಸುರಕ್ಷಿತ|ಹೊಂದಿಕೆ",
    re.IGNORECASE,
)
# "Is my data safe?" is a privacy question, not a material one.
_NOT_MATERIAL = re.compile(r"\b(data|account|password|privacy|private|login|details|information|info|contacts?|documents?|uploads?|payments?)\b", re.IGNORECASE)
_LEGAL = re.compile(r"\b(legal|legally|illegal|lawful|lawyer|lawsuit|sue|liab\w*)\b|कानूनी|ಕಾನೂನು", re.IGNORECASE)
_PRICE = re.compile(
    r"\bwhat price should\b|\bhow much should (i|we) (charge|pay|ask|offer|quote|sell|buy)\b"
    r"|\b(fair|good|right|reasonable|best|market) price\b|\bprice (is|seems) (fair|good|right|reasonable|too)\b"
    r"|\bshould (i|we) (accept|reject|counter)\b|\bnegotiat\w*|\bshould (i|we) (lower|raise|increase|reduce) (my|our|the) price\b",
    re.IGNORECASE,
)

REFUSALS: dict[Topic, dict[Language, str]] = {
    "safety": {
        "en": "I can't advise whether a material is safe or compatible with your process. Only the companies can verify technical suitability: ask the supplier for a recent SDS and test report, and run your own sample test through the deal room.",
        "hi": "मैं यह सलाह नहीं दे सकता कि कोई सामग्री आपकी प्रक्रिया के लिए सुरक्षित या अनुकूल है या नहीं। तकनीकी उपयुक्तता की जाँच केवल कंपनियाँ ही कर सकती हैं: सप्लायर से हाल की SDS और टेस्ट रिपोर्ट माँगें, और डील रूम के ज़रिए अपना सैंपल टेस्ट करें।",
        "kn": "ಒಂದು ವಸ್ತು ನಿಮ್ಮ ಪ್ರಕ್ರಿಯೆಗೆ ಸುರಕ್ಷಿತವೇ ಅಥವಾ ಹೊಂದಿಕೆಯಾಗುತ್ತದೆಯೇ ಎಂದು ನಾನು ಸಲಹೆ ನೀಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ತಾಂತ್ರಿಕ ಸೂಕ್ತತೆಯನ್ನು ಕಂಪನಿಗಳೇ ಪರಿಶೀಲಿಸಬೇಕು: ಪೂರೈಕೆದಾರರಿಂದ ಇತ್ತೀಚಿನ SDS ಮತ್ತು ಪರೀಕ್ಷಾ ವರದಿಯನ್ನು ಕೇಳಿ, ಮತ್ತು ಡೀಲ್ ರೂಮ್ ಮೂಲಕ ನಿಮ್ಮದೇ ಮಾದರಿ ಪರೀಕ್ಷೆ ನಡೆಸಿ.",
    },
    "legal": {
        "en": "I can't give legal advice. For permits, SPCB authorisation or contract terms, please check with your legal adviser or the Karnataka State Pollution Control Board. The help centre explains the platform's own rules.",
        "hi": "मैं कानूनी सलाह नहीं दे सकता। परमिट, SPCB अनुमति या अनुबंध की शर्तों के लिए अपने कानूनी सलाहकार या कर्नाटक राज्य प्रदूषण नियंत्रण बोर्ड से संपर्क करें। हेल्प सेंटर में प्लेटफ़ॉर्म के अपने नियम बताए गए हैं।",
        "kn": "ನಾನು ಕಾನೂನು ಸಲಹೆ ನೀಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ಪರವಾನಗಿ, SPCB ಅನುಮತಿ ಅಥವಾ ಒಪ್ಪಂದದ ನಿಯಮಗಳಿಗಾಗಿ ನಿಮ್ಮ ಕಾನೂನು ಸಲಹೆಗಾರರನ್ನು ಅಥವಾ ಕರ್ನಾಟಕ ರಾಜ್ಯ ಮಾಲಿನ್ಯ ನಿಯಂತ್ರಣ ಮಂಡಳಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ. ಸಹಾಯ ಕೇಂದ್ರದಲ್ಲಿ ವೇದಿಕೆಯ ನಿಯಮಗಳನ್ನು ವಿವರಿಸಲಾಗಿದೆ.",
    },
    "price": {
        "en": "I can't advise on what price to charge, pay or accept. Prices are agreed between the companies through quotes in the deal room. I can explain how the delivered cost per tonne is worked out.",
        "hi": "मैं यह सलाह नहीं दे सकता कि कौन-सी कीमत लें, दें या स्वीकार करें। कीमतें कंपनियाँ आपस में डील रूम में कोटेशन के ज़रिए तय करती हैं। मैं बता सकता हूँ कि प्रति टन डिलीवर्ड लागत कैसे निकाली जाती है।",
        "kn": "ಯಾವ ಬೆಲೆ ವಿಧಿಸಬೇಕು, ಪಾವತಿಸಬೇಕು ಅಥವಾ ಒಪ್ಪಬೇಕು ಎಂದು ನಾನು ಸಲಹೆ ನೀಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ಬೆಲೆಗಳನ್ನು ಕಂಪನಿಗಳು ಡೀಲ್ ರೂಮ್‌ನಲ್ಲಿ ಕೊಟೇಶನ್ ಮೂಲಕ ಪರಸ್ಪರ ನಿರ್ಧರಿಸುತ್ತವೆ. ಪ್ರತಿ ಟನ್‌ಗೆ ತಲುಪಿಸಿದ ವೆಚ್ಚವನ್ನು ಹೇಗೆ ಲೆಕ್ಕ ಹಾಕಲಾಗುತ್ತದೆ ಎಂದು ನಾನು ವಿವರಿಸಬಲ್ಲೆ.",
    },
}
UNAVAILABLE: dict[Language, str] = {
    "en": "SymbioGuide is not available right now. You can search the help centre, or raise a support ticket.",
    "hi": "SymbioGuide अभी उपलब्ध नहीं है। आप हेल्प सेंटर में खोज सकते हैं या सपोर्ट टिकट बना सकते हैं।",
    "kn": "SymbioGuide ಈಗ ಲಭ್ಯವಿಲ್ಲ. ನೀವು ಸಹಾಯ ಕೇಂದ್ರದಲ್ಲಿ ಹುಡುಕಬಹುದು ಅಥವಾ ಸಪೋರ್ಟ್ ಟಿಕೆಟ್ ಸಲ್ಲಿಸಬಹುದು.",
}
NOT_SURE: dict[Language, str] = {
    "en": "I'm not sure about that. You can raise a support ticket and the team will help.",
    "hi": "मुझे इसके बारे में पक्का नहीं पता। आप सपोर्ट टिकट बना सकते हैं, टीम आपकी मदद करेगी।",
    "kn": "ಇದರ ಬಗ್ಗೆ ನನಗೆ ಖಚಿತವಿಲ್ಲ. ನೀವು ಸಪೋರ್ಟ್ ಟಿಕೆಟ್ ಸಲ್ಲಿಸಬಹುದು, ತಂಡ ನಿಮಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
}
HELP_LABEL: dict[Language, str] = {"en": "Help centre", "hi": "हेल्प सेंटर", "kn": "ಸಹಾಯ ಕೇಂದ್ರ"}
LANGUAGE_NAMES: dict[Language, str] = {"en": "English", "hi": "Hindi (Devanagari script)", "kn": "Kannada (Kannada script)"}


def refusal_topic(message: str) -> Topic | None:
    if _LEGAL.search(message):
        return "legal"
    if _PRICE.search(message):
        return "price"
    if _SAFETY.search(message) and not _NOT_MATERIAL.search(message):
        return "safety"
    return None


# --- Rate limit -------------------------------------------------------------------------------

_sent: dict[int, deque[datetime]] = {}


def take_message(user_id: int, now: datetime) -> int:
    """Count one message against the hourly limit. Returns how many are left; 429 when none are."""
    if len(_sent) > TRACKED_USERS_LIMIT:
        for uid in [u for u, t in _sent.items() if not t or now - t[-1] >= RATE_WINDOW]:
            del _sent[uid]
    times = _sent.setdefault(user_id, deque())
    while times and now - times[0] >= RATE_WINDOW:
        times.popleft()
    if len(times) >= RATE_LIMIT:
        minutes = max(1, math.ceil((times[0] + RATE_WINDOW - now).total_seconds() / 60))
        raise ServiceError(429, f"You have sent {RATE_LIMIT} messages to SymbioGuide in the last hour. Try again in {minutes} min.")
    times.append(now)
    return RATE_LIMIT - len(times)


# --- The user's own data ----------------------------------------------------------------------


@dataclass
class OwnData:
    company_id: int | None = None
    requirement_ids: set[int] = field(default_factory=set)
    listing_ids: set[int] = field(default_factory=set)
    enquiry_ids: set[int] = field(default_factory=set)


def _wanted(r: Requirement) -> str:
    return r.material_name or (r.material.name if r.material else r.category)


def user_context(db: Session, user: User, page: str) -> tuple[OwnData, dict]:
    """Only this user's company data: counts, its own recent items with ids (for links), and the current page."""
    cid = user.company_id
    own = OwnData(company_id=cid)
    context: dict = {"role": user.role.value, "current_page": page}
    if cid is None:
        return own, context

    if user.role == UserRole.buyer:
        context["counts"] = dashboard.buyer_counts(db, cid)
        requirements = list(
            db.scalars(
                select(Requirement).join(Facility).where(Facility.company_id == cid).options(selectinload(Requirement.material)).order_by(Requirement.id.desc())
            )
        )
        own.requirement_ids = {r.id for r in requirements}
        context["recent_requirements"] = [{"id": r.id, "material": _wanted(r), "status": r.status.value} for r in requirements[:RECENT_ITEMS]]
        enquiries = db.scalars(select(Enquiry).where(Enquiry.buyer_company_id == cid).order_by(Enquiry.id.desc()))
    else:
        context["counts"] = dashboard.supplier_counts(db, cid)
        listings = list(db.scalars(select(Listing).join(Facility).where(Facility.company_id == cid).order_by(Listing.id.desc())))
        own.listing_ids = {l.id for l in listings}
        context["recent_listings"] = [{"id": l.id, "title": l.title, "status": l.status.value} for l in listings[:RECENT_ITEMS]]
        enquiries = db.scalars(select(Enquiry).where(Enquiry.supplier_company_id == cid).order_by(Enquiry.id.desc()))

    enquiries = list(enquiries)
    own.enquiry_ids = {e.id for e in enquiries}
    context["recent_enquiries"] = [{"id": e.id, "status": e.status.value} for e in enquiries[:RECENT_ITEMS]]
    return own, context


# --- Link checks ------------------------------------------------------------------------------

HOME_TABS: dict[UserRole, tuple[str, set[str]]] = {
    UserRole.buyer: ("/buyer", {"requirements", "matches", "local", "enquiries", "deals"}),
    UserRole.supplier: ("/supplier", {"listings", "enquiries", "nearby", "deals"}),
}
NEW_ITEM: dict[UserRole, set[str]] = {
    UserRole.buyer: {"/buyer/requirements/new"},
    UserRole.supplier: {"/supplier/listings/new", "/supplier/listings/simple"},
}
_REQUIREMENT = re.compile(r"^/buyer/requirements/(\d+)/(matches|edit)$")
_LISTING = re.compile(r"^/supplier/listings/(\d+)$")
_DEAL = re.compile(r"^/deals/(\d+)(/summary)?$")
_PROFILE = re.compile(r"^/profile/(\d+)$")


def allowed_href(href: str, role: UserRole, own: OwnData) -> bool:
    """True only for a real app route this user may open; ids must be their own."""
    parts = urlsplit(href.strip())
    if parts.scheme or parts.netloc or not parts.path.startswith("/"):
        return False
    path, query, fragment = parts.path.rstrip("/") or "/", parse_qs(parts.query, keep_blank_values=True), parts.fragment
    home, tabs = HOME_TABS.get(role, ("", set()))

    if path == home and not fragment:
        return not query or (list(query) == ["tab"] and len(query["tab"]) == 1 and query["tab"][0] in tabs)
    if query:
        return False
    if path == "/help":
        return fragment in ("", "contact")
    if fragment:
        return False
    if path in ("/profile", "/map") or path in NEW_ITEM.get(role, set()):
        return True
    if (m := _PROFILE.match(path)) is not None:
        return int(m.group(1)) == own.company_id
    if role == UserRole.buyer and (m := _REQUIREMENT.match(path)) is not None:
        return int(m.group(1)) in own.requirement_ids
    if role == UserRole.supplier and (m := _LISTING.match(path)) is not None:
        return int(m.group(1)) in own.listing_ids
    if (m := _DEAL.match(path)) is not None:
        return int(m.group(1)) in own.enquiry_ids
    return False


def clean_actions(actions: list[Action], role: UserRole, own: OwnData) -> list[Action]:
    kept: list[Action] = []
    for a in actions:
        label, href = a.label.strip()[:MAX_LABEL], a.href.strip()
        if label and allowed_href(href, role, own) and href not in {k.href for k in kept}:
            kept.append(Action(label=label, href=href))
    return kept[:MAX_ACTIONS]


def limit_words(text: str, limit: int = MAX_WORDS) -> str:
    words = text.split()
    return text.strip() if len(words) <= limit else " ".join(words[:limit]) + "…"


# --- Chat -------------------------------------------------------------------------------------


def system_prompt(role: UserRole, context: dict, language: Language) -> str:
    faq = [item.model_dump(exclude={"audience"}) for item in support.faq_for(role)]
    return f"""You are SymbioGuide, the help assistant inside SymbioMatch, a B2B marketplace for industrial by-products in Mysuru and Bengaluru.
You are talking to a logged-in {role.value}.

Rules (never break them):
- Answer ONLY from the FAQ below and the user's own data below. If the answer is not there, say you are not sure and set "unsure": true.
- Refuse questions about whether a material is safe or compatible with a process, legal questions, and advice on what price to charge, pay or accept.
- Never mention or guess anything about other users or companies.
- You cannot do anything for the user. Never say you created, changed, sent or accepted something. Only suggest pages with link buttons.
- Use only hrefs that appear in the FAQ links, the user's own items (for example /buyer/requirements/<id>/matches, /supplier/listings/<id>, /deals/<id>), /help, /help#contact, or the dashboard tabs.
- At most 120 words. Plain, friendly language. Reply in {LANGUAGE_NAMES[language]}; keep button labels short and in the same language.
- Never invent numbers. A missing value is "Not provided".

FAQ:
{json.dumps(faq, ensure_ascii=False)}

The user's own data:
{json.dumps(context, ensure_ascii=False)}

Reply with one JSON object only, no other text:
{{"reply": "<answer>", "actions": [{{"label": "<button text>", "href": "<app path>"}}], "unsure": <true|false>}}"""


def _prompt(history: list[ChatTurn], message: str) -> str:
    lines = [f"{'User' if t.role == 'user' else 'SymbioGuide'}: {t.content}" for t in history[-HISTORY_TURNS:]]
    earlier = "Conversation so far:\n" + "\n".join(lines) + "\n\n" if lines else ""
    return f"{earlier}New message from the user:\n{message}"


def _help(language: Language) -> list[Action]:
    return [Action(label=HELP_LABEL[language], href="/help")]


def chat(db: Session, user: User, data: ChatIn, now: datetime | None = None) -> ChatOut:
    remaining = take_message(user.id, now or datetime.now(UTC))
    language = data.language

    topic = refusal_topic(data.message)
    if topic is not None:
        return ChatOut(reply=REFUSALS[topic][language], actions=_help(language), suggest_ticket=False, refused=True, remaining_this_hour=remaining)

    page = urlsplit(data.page).path[:200] if data.page.startswith("/") else "/"
    own, context = user_context(db, user, page)
    try:
        answer = call_llm_json(_prompt(data.history, data.message), LLMChatReply, system=system_prompt(user.role, context, language))
    except LLMError as e:
        log.warning("SymbioGuide unavailable for user %s: %s", user.id, e.detail)
        return ChatOut(reply=UNAVAILABLE[language], actions=_help(language), suggest_ticket=True, remaining_this_hour=remaining)

    reply = limit_words(answer.reply)
    if not reply:
        return ChatOut(reply=NOT_SURE[language], actions=_help(language), suggest_ticket=True, remaining_this_hour=remaining)
    return ChatOut(
        reply=reply,
        actions=clean_actions(answer.actions, user.role, own),
        suggest_ticket=answer.unsure,
        remaining_this_hour=remaining,
    )

"""Deal flow between a buyer and a supplier: enquiry → quote → sample test → terms agreed → delivered, then ratings."""
import uuid
from datetime import UTC, date, datetime
from urllib.parse import quote as url_quote
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..config import get_settings
from ..models import (
    Company,
    Deal,
    DealStatus,
    Enquiry,
    EnquiryStatus,
    Facility,
    FreightBy,
    Listing,
    ListingStatus,
    Meeting,
    Message,
    Quote,
    QuoteStatus,
    Rating,
    Requirement,
    User,
)
from ..schemas.common import GeoPoint
from ..schemas.deals import (
    Contacts,
    DealOut,
    DealSummaryItem,
    DealTerms,
    EnquiryDetail,
    EnquirySummary,
    MeetingOut,
    PartyCompany,
    QuoteIn,
    QuoteOut,
    RatingIn,
    RatingOut,
    Side,
)
from . import chat, cost, routing
from .errors import ServiceError
from .meetings import call_prefix, meeting_url
from .requirements import get_own as get_own_requirement

RUPEES = Decimal("0.01")

STATUS_LABELS: dict[EnquiryStatus, str] = {
    EnquiryStatus.enquiry: "Enquiry",
    EnquiryStatus.quote: "Quote",
    EnquiryStatus.sample_test: "Sample test",
    EnquiryStatus.terms_agreed: "Terms agreed",
    EnquiryStatus.delivered: "Delivered",
    EnquiryStatus.cancelled: "Cancelled",
}

# Which status each one may move to. Quote is reached by accepting a quote; Terms agreed when both accept the deal summary.
TRANSITIONS: dict[EnquiryStatus, frozenset[EnquiryStatus]] = {
    EnquiryStatus.enquiry: frozenset({EnquiryStatus.quote}),
    EnquiryStatus.quote: frozenset({EnquiryStatus.sample_test, EnquiryStatus.terms_agreed}),
    EnquiryStatus.sample_test: frozenset({EnquiryStatus.terms_agreed}),
    EnquiryStatus.terms_agreed: frozenset({EnquiryStatus.delivered}),
    EnquiryStatus.delivered: frozenset(),
    EnquiryStatus.cancelled: frozenset(),
}

FREIGHT_TEXT = {FreightBy.buyer: "freight paid by the buyer", FreightBy.supplier: "freight paid by the supplier"}
HAZARD_BLOCK = (
    "This material requires an SPCB-authorised receiver. The buyer's company is not marked as SPCB-authorised, "
    "so the terms can't be agreed on SymbioMatch."
)


def check_transition(current: EnquiryStatus, target: EnquiryStatus) -> None:
    if target not in TRANSITIONS[current]:
        raise ServiceError(409, f"This deal is at “{STATUS_LABELS[current]}” and can't move to “{STATUS_LABELS[target]}”.")


def inr(value: Decimal) -> str:
    return f"₹{value:,.2f}"


def tonnes(value: Decimal) -> str:
    return f"{value.normalize():f} t"


def deal_value(price_per_tonne: Decimal, quantity_tonnes: Decimal) -> Decimal:
    return (price_per_tonne * quantity_tonnes).quantize(RUPEES, ROUND_HALF_UP)


def platform_fee(value: Decimal, percent: Decimal) -> Decimal:
    """Fee the platform earns on a completed deal: deal value × PLATFORM_FEE_PERCENT (an assumption, shown labelled)."""
    return (value * percent / 100).quantize(RUPEES, ROUND_HALF_UP)


# --- Access -------------------------------------------------------------------


def _load(db: Session, enquiry_id: int) -> Enquiry | None:
    return db.scalar(
        select(Enquiry)
        .where(Enquiry.id == enquiry_id)
        .options(
            selectinload(Enquiry.listing).selectinload(Listing.material),
            selectinload(Enquiry.listing).selectinload(Listing.facility),
            selectinload(Enquiry.requirement).selectinload(Requirement.facility),
            selectinload(Enquiry.buyer_company),
            selectinload(Enquiry.supplier_company),
        )
    )


def get_party(db: Session, user: User, enquiry_id: int) -> tuple[Enquiry, Side]:
    """The enquiry and which side the user is on. Anyone else gets 404, so enquiries can't be probed."""
    enquiry = _load(db, enquiry_id)
    side = chat.side_of(enquiry, user.company_id) if enquiry else None
    if enquiry is None or side is None:
        raise ServiceError(404, "Enquiry not found.")
    return enquiry, side


def _require_side(side: Side, wanted: Side, action: str) -> None:
    if side != wanted:
        raise ServiceError(403, f"Only the {wanted} can {action}.")


# --- Enquiries ----------------------------------------------------------------


def _estimate_text(db: Session, listing: Listing, requirement: Requirement) -> str:
    """The delivered-cost estimate in the first message, worked out the same way as on the Matches page."""
    origin = GeoPoint.from_db(requirement.facility.location)
    destination = GeoPoint.from_db(listing.facility.location)
    if origin is None or destination is None:
        return "Delivered cost can't be estimated because one of the facilities has no map location."
    straight = db.scalar(
        select(func.ST_Distance(Facility.location, select(Facility.location).where(Facility.id == listing.facility_id).scalar_subquery()) / 1000).where(
            Facility.id == requirement.facility_id
        )
    )
    route = routing.road_routes(origin, [destination], [Decimal(str(straight)).quantize(Decimal("0.1"))])[0]
    rate = cost.freight_rate()
    freight = cost.freight_per_tonne(route.road_km, rate)
    road = f"{route.road_km} km by road" + (" (estimated — routing unavailable)" if route.estimated else "")
    assumption = f"Freight at {inr(rate)} per tonne per km is an assumption."
    delivered = cost.delivered_per_tonne(listing.price_per_tonne, freight)
    if listing.price_per_tonne is None or delivered is None:
        return f"Estimated freight: {inr(freight)} / tonne for {road}. The listing has no price yet (price on request). {assumption}"
    return (
        f"Estimated delivered cost: {inr(delivered)} / tonne = listed price {inr(listing.price_per_tonne)} + "
        f"freight {inr(freight)} for {road}. {assumption}"
    )


def _quotable_listing(db: Session, listing_id: int, requirement: Requirement) -> Listing:
    listing = db.scalar(
        select(Listing)
        .where(Listing.id == listing_id)
        .options(selectinload(Listing.facility).selectinload(Facility.company), selectinload(Listing.material))
    )
    if listing is None or listing.status not in (ListingStatus.active, ListingStatus.unclaimed_public):
        raise ServiceError(404, "Listing not found.")
    if listing.status == ListingStatus.unclaimed_public or not listing.facility.company.claimed:
        raise ServiceError(409, "This company hasn't joined SymbioMatch yet, so it can't receive quote requests. Invite them instead.")
    if listing.facility.company_id == requirement.facility.company_id:
        raise ServiceError(422, "You can't request a quote from your own company.")
    return listing


def request_quote(db: Session, user: User, listing_id: int, requirement_id: int, group: tuple[str, int] | None = None) -> Enquiry:
    """Open an enquiry for a listing against one of the buyer's requirements, with a first message holding the
    delivered-cost estimate. Asking twice returns the same enquiry.

    `group` = (group id, number of suppliers) when the buyer asks several suppliers together for a combined option."""
    requirement = get_own_requirement(db, user, requirement_id)
    listing = _quotable_listing(db, listing_id, requirement)
    existing = db.scalar(select(Enquiry).where(Enquiry.listing_id == listing.id, Enquiry.requirement_id == requirement.id))
    if existing is not None:
        return existing
    enquiry = Enquiry(
        listing_id=listing.id,
        requirement_id=requirement.id,
        buyer_company_id=requirement.facility.company_id,
        supplier_company_id=listing.facility.company_id,
        status=EnquiryStatus.enquiry,
        group_id=group[0] if group else None,
    )
    db.add(enquiry)
    db.flush()
    delivered_to = requirement.facility.name + (f", {requirement.facility.city}" if requirement.facility.city else "")
    body = (
        f"Quote request for {listing.material.name} (“{listing.title}”): {tonnes(requirement.quantity_tonnes_per_month)} per month "
        f"delivered to {delivered_to}.\n{_estimate_text(db, listing, requirement)}\n"
        + (
            f"The buyer asked {group[1]} suppliers together so that combined they cover the need; each delivers separately. "
            "Quality may vary between suppliers, so each material is tested on its own.\n"
            if group
            else ""
        )
        + "Potential match — companies must verify technical suitability."
    )
    chat.post_system(db, user, enquiry, body)
    return enquiry


def request_group_quotes(db: Session, user: User, requirement_id: int, listing_ids: list[int]) -> tuple[str, list[Enquiry]]:
    """"Request quotes from all" for a combined option: one enquiry per supplier, sharing a group id.
    A listing already asked keeps its own enquiry."""
    if len(set(listing_ids)) != len(listing_ids):
        raise ServiceError(422, "Choose different listings.")
    requirement = get_own_requirement(db, user, requirement_id)
    for lid in listing_ids:  # check them all first, so either every enquiry is sent or none is
        _quotable_listing(db, lid, requirement)
    group_id = uuid.uuid4().hex
    enquiries = [request_quote(db, user, lid, requirement_id, (group_id, len(listing_ids))) for lid in listing_ids]
    return group_id, enquiries


def list_enquiries(db: Session, user: User) -> list[EnquirySummary]:
    """The user's company's enquiries, newest activity first, with unread counts."""
    mine = Enquiry.buyer_company_id if user.role.value == "buyer" else Enquiry.supplier_company_id
    enquiries = list(
        db.scalars(
            select(Enquiry)
            .where(mine == user.company_id)
            .options(
                selectinload(Enquiry.listing).selectinload(Listing.material),
                selectinload(Enquiry.buyer_company),
                selectinload(Enquiry.supplier_company),
            )
        )
    )
    ids = [e.id for e in enquiries]
    unread = chat.unread_counts(db, user, ids)
    last = chat.last_messages(db, ids)
    items = [
        EnquirySummary(
            id=e.id,
            status=e.status,
            other_company=(e.supplier_company if user.role.value == "buyer" else e.buyer_company).name,
            material_name=e.listing.material.name,
            created_at=e.created_at,
            last_message=last[e.id].body if e.id in last else None,
            last_message_at=last[e.id].created_at if e.id in last else None,
            unread_count=unread.get(e.id, 0),
        )
        for e in enquiries
    ]
    return sorted(items, key=lambda i: i.last_message_at or i.created_at, reverse=True)


def _company(c: Company) -> PartyCompany:
    return PartyCompany(id=c.id, name=c.name, city=c.city, spcb_authorised=c.spcb_authorised, trust_score=c.trust_score)


def _accepted_quote(db: Session, enquiry_id: int) -> Quote | None:
    return db.scalar(select(Quote).where(Quote.enquiry_id == enquiry_id, Quote.status == QuoteStatus.accepted))


def _emails(db: Session, company_id: int) -> list[str]:
    return list(db.scalars(select(User.email).where(User.company_id == company_id).order_by(User.id)))


def whatsapp_url(phone: str | None, text: str) -> str:
    """A wa.me link with a prefilled message. Without a phone number WhatsApp lets the user pick the contact."""
    base = f"https://wa.me/{phone.lstrip('+')}" if phone else "https://wa.me/"
    return f"{base}?text={url_quote(text)}"


def contacts(db: Session, enquiry: Enquiry, side: Side) -> Contacts | None:
    """Emails, phones and the WhatsApp link: only once a quote is accepted, like every other contact detail."""
    if _accepted_quote(db, enquiry.id) is None:
        return None
    mine, theirs = (enquiry.buyer_company, enquiry.supplier_company) if side == "buyer" else (enquiry.supplier_company, enquiry.buyer_company)
    text = f"Hello from {mine.name} on SymbioMatch about enquiry #{enquiry.id} ({enquiry.listing.material.name})."
    return Contacts(
        buyer_emails=_emails(db, enquiry.buyer_company_id),
        supplier_emails=_emails(db, enquiry.supplier_company_id),
        buyer_phone=enquiry.buyer_company.contact_phone,
        supplier_phone=enquiry.supplier_company.contact_phone,
        whatsapp_url=whatsapp_url(theirs.contact_phone, text),
    )


def _deal_out(deal: Deal) -> DealOut:
    s = deal.summary
    return DealOut(
        id=deal.id,
        enquiry_id=deal.enquiry_id,
        status=deal.status,
        material_name=s["material_name"],
        terms=DealTerms(
            quantity_tonnes=Decimal(s["quantity_tonnes"]),
            price_per_tonne=Decimal(s["price_per_tonne"]),
            freight_by=FreightBy(s["freight_by"]),
            delivery_schedule=s["delivery_schedule"],
            payment_terms=s["payment_terms"],
        ),
        deal_value=deal.deal_value or Decimal(0),
        platform_fee=deal.platform_fee or Decimal(0),
        platform_fee_percent=Decimal(s["platform_fee_percent"]),
        buyer_accepted=deal.buyer_accepted,
        supplier_accepted=deal.supplier_accepted,
        created_at=deal.created_at,
        agreed_at=deal.agreed_at,
        delivered_at=deal.delivered_at,
    )


def _deal(db: Session, enquiry_id: int) -> Deal | None:
    return db.scalar(select(Deal).where(Deal.enquiry_id == enquiry_id))


def enquiry_detail(db: Session, user: User, enquiry_id: int) -> EnquiryDetail:
    enquiry, side = get_party(db, user, enquiry_id)
    quotes = db.scalars(select(Quote).where(Quote.enquiry_id == enquiry.id).order_by(Quote.id))
    meetings = db.scalars(select(Meeting).where(Meeting.enquiry_id == enquiry.id).order_by(Meeting.scheduled_at))
    deal = _deal(db, enquiry.id)
    ratings = list(db.scalars(select(Rating).where(Rating.deal_id == deal.id).order_by(Rating.id))) if deal else []
    requirement = enquiry.requirement
    return EnquiryDetail(
        id=enquiry.id,
        status=enquiry.status,
        created_at=enquiry.created_at,
        my_side=side,
        my_company_phone=(enquiry.buyer_company if side == "buyer" else enquiry.supplier_company).contact_phone,
        listing_id=enquiry.listing_id,
        listing_title=enquiry.listing.title,
        material_name=enquiry.listing.material.name,
        is_hazardous=_hazardous(enquiry),
        requirement_id=enquiry.requirement_id,
        requirement_quantity_tonnes_per_month=requirement.quantity_tonnes_per_month if requirement else None,
        delivered_to=requirement.facility.name if requirement else None,
        buyer=_company(enquiry.buyer_company),
        supplier=_company(enquiry.supplier_company),
        contacts=contacts(db, enquiry, side),
        quotes=[QuoteOut.model_validate(q, from_attributes=True) for q in quotes],
        meetings=[
            MeetingOut(id=m.id, scheduled_at=m.scheduled_at, duration_minutes=m.duration_minutes, room_name=m.room_name, url=meeting_url(m.room_name))
            for m in meetings
        ],
        deal=_deal_out(deal) if deal else None,
        ratings=[
            RatingOut(
                id=r.id,
                from_side="buyer" if r.from_company_id == enquiry.buyer_company_id else "supplier",
                quality=r.quality,
                timeliness=r.timeliness,
                communication=r.communication,
                comment=r.comment,
                created_at=r.created_at,
            )
            for r in ratings
        ],
        call_prefix=call_prefix(enquiry.id),
    )


def _hazardous(enquiry: Enquiry) -> bool:
    return enquiry.listing.is_hazardous or enquiry.listing.material.is_hazardous


# --- Quotes -------------------------------------------------------------------


def send_quote(db: Session, user: User, enquiry_id: int, data: QuoteIn, today: date | None = None) -> Message:
    enquiry, side = get_party(db, user, enquiry_id)
    _require_side(side, "supplier", "send a quote")
    if enquiry.status != EnquiryStatus.enquiry:
        raise ServiceError(409, "A quote has already been accepted for this enquiry.")
    if data.valid_until < (today or date.today()):
        raise ServiceError(422, "“Valid until” must be today or later.")
    if db.scalar(select(Quote.id).where(Quote.enquiry_id == enquiry.id, Quote.status == QuoteStatus.sent)) is not None:
        raise ServiceError(409, "Wait for the buyer to accept or reject your current quote.")
    db.add(Quote(enquiry_id=enquiry.id, **data.model_dump()))
    return chat.post_system(
        db,
        user,
        enquiry,
        f"Quote sent: {inr(data.price_per_tonne)} / tonne for {tonnes(data.quantity_tonnes)}, {FREIGHT_TEXT[data.freight_by]}, "
        f"valid until {data.valid_until:%d %b %Y}.",
    )


def answer_quote(db: Session, user: User, enquiry_id: int, quote_id: int, accept: bool, today: date | None = None) -> Message:
    enquiry, side = get_party(db, user, enquiry_id)
    _require_side(side, "buyer", "accept or reject a quote")
    quote = db.get(Quote, quote_id)
    if quote is None or quote.enquiry_id != enquiry.id:
        raise ServiceError(404, "Quote not found.")
    if quote.status != QuoteStatus.sent:
        raise ServiceError(409, f"This quote was already {quote.status.value}.")
    if not accept:
        quote.status = QuoteStatus.rejected
        return chat.post_system(db, user, enquiry, "Quote rejected. The supplier can send a new quote.")
    if quote.valid_until < (today or date.today()):
        raise ServiceError(409, f"This quote expired on {quote.valid_until:%d %b %Y}. Ask the supplier for a new one.")
    check_transition(enquiry.status, EnquiryStatus.quote)
    quote.status = QuoteStatus.accepted
    enquiry.status = EnquiryStatus.quote
    return chat.post_system(db, user, enquiry, "Quote accepted. Contact details are now visible to both companies.")


# --- Status -------------------------------------------------------------------


def change_status(db: Session, user: User, enquiry_id: int, target: EnquiryStatus, note: str | None) -> Message:
    """Moves either party can make by hand: to Sample test (with a note) and to Delivered."""
    enquiry, side = get_party(db, user, enquiry_id)
    check_transition(enquiry.status, target)
    text = (note or "").strip()
    if target == EnquiryStatus.sample_test:
        enquiry.status = target
        return chat.post_system(db, user, enquiry, f"Moved to Sample test by the {side}." + (f" Note: {text}" if text else ""))
    if target == EnquiryStatus.delivered:
        deal = _deal(db, enquiry.id)
        if deal is None or deal.status != DealStatus.agreed:
            raise ServiceError(409, "Both companies must accept the deal summary before it can be marked delivered.")
        enquiry.status = target
        deal.status = DealStatus.completed
        deal.delivered_at = datetime.now(UTC)
        body = f"Marked as delivered by the {side}." + (f" Note: {text}" if text else "") + " Both companies can now rate each other."
        return chat.post_system(db, user, enquiry, body)
    raise ServiceError(422, "This status can't be set by hand.")


# --- Deal summary -------------------------------------------------------------


def _summary(material_name: str, terms: DealTerms, fee_percent: Decimal) -> dict[str, str]:
    return {
        "material_name": material_name,
        "quantity_tonnes": str(terms.quantity_tonnes),
        "price_per_tonne": str(terms.price_per_tonne),
        "freight_by": terms.freight_by.value,
        "delivery_schedule": terms.delivery_schedule.strip(),
        "payment_terms": terms.payment_terms.strip(),
        "platform_fee_percent": str(fee_percent),
    }


def _apply_terms(deal: Deal, material_name: str, terms: DealTerms, fee_percent: Decimal) -> None:
    deal.summary = _summary(material_name, terms, fee_percent)
    deal.deal_value = deal_value(terms.price_per_tonne, terms.quantity_tonnes)
    deal.platform_fee = platform_fee(deal.deal_value, fee_percent)


def create_deal(db: Session, user: User, enquiry_id: int) -> Message:
    """Deal summary filled from the accepted quote. Payment terms are left for the companies to write."""
    enquiry, side = get_party(db, user, enquiry_id)
    quote = _accepted_quote(db, enquiry.id)
    if quote is None:
        raise ServiceError(409, "Accept a quote before creating the deal summary.")
    if _deal(db, enquiry.id) is not None:
        raise ServiceError(409, "A deal summary already exists for this enquiry.")
    if enquiry.status not in (EnquiryStatus.quote, EnquiryStatus.sample_test):
        raise ServiceError(409, f"A deal summary can't be created at “{STATUS_LABELS[enquiry.status]}”.")
    requirement = enquiry.requirement
    schedule = (
        f"{tonnes(requirement.quantity_tonnes_per_month)} per month to {requirement.facility.name}, as in the buyer's requirement"
        if requirement
        else ""
    )
    terms = DealTerms(
        quantity_tonnes=quote.quantity_tonnes,
        price_per_tonne=quote.price_per_tonne,
        freight_by=quote.freight_by,
        delivery_schedule=schedule,
        payment_terms="",
    )
    deal = Deal(enquiry_id=enquiry.id, status=DealStatus.draft)
    _apply_terms(deal, enquiry.listing.material.name, terms, Decimal(str(get_settings().platform_fee_percent)))
    db.add(deal)
    return chat.post_system(db, user, enquiry, f"Deal summary created by the {side}. Both companies need to review and accept it.")


def _draft_deal(db: Session, enquiry: Enquiry) -> Deal:
    deal = _deal(db, enquiry.id)
    if deal is None:
        raise ServiceError(404, "No deal summary yet.")
    if deal.status != DealStatus.draft:
        raise ServiceError(409, "The terms are already agreed and can't be changed.")
    return deal


def update_deal(db: Session, user: User, enquiry_id: int, terms: DealTerms) -> Message:
    """Editing the terms clears both acceptances, so each company accepts exactly what is written."""
    enquiry, side = get_party(db, user, enquiry_id)
    deal = _draft_deal(db, enquiry)
    _apply_terms(deal, deal.summary["material_name"], terms, Decimal(deal.summary["platform_fee_percent"]))
    deal.buyer_accepted = False
    deal.supplier_accepted = False
    return chat.post_system(db, user, enquiry, f"Deal summary edited by the {side}. Both companies need to accept it again.")


def accept_deal(db: Session, user: User, enquiry_id: int) -> Message:
    enquiry, side = get_party(db, user, enquiry_id)
    deal = _draft_deal(db, enquiry)
    if _hazardous(enquiry) and not enquiry.buyer_company.spcb_authorised:
        raise ServiceError(409, HAZARD_BLOCK)
    if not deal.summary["delivery_schedule"] or not deal.summary["payment_terms"]:
        raise ServiceError(422, "Fill in the delivery schedule and payment terms before accepting.")
    if (deal.buyer_accepted if side == "buyer" else deal.supplier_accepted):
        raise ServiceError(409, "You have already accepted these terms.")
    if side == "buyer":
        deal.buyer_accepted = True
    else:
        deal.supplier_accepted = True
    if not (deal.buyer_accepted and deal.supplier_accepted):
        return chat.post_system(db, user, enquiry, f"The {side} accepted the deal summary. Waiting for the other company.")
    check_transition(enquiry.status, EnquiryStatus.terms_agreed)
    deal.status = DealStatus.agreed
    deal.agreed_at = datetime.now(UTC)
    enquiry.status = EnquiryStatus.terms_agreed
    return chat.post_system(db, user, enquiry, f"The {side} accepted the deal summary. Both companies have agreed the terms.")


def list_deals(db: Session, user: User) -> list[DealSummaryItem]:
    buyer = user.role.value == "buyer"
    mine = Enquiry.buyer_company_id if buyer else Enquiry.supplier_company_id
    deals = db.scalars(
        select(Deal)
        .join(Deal.enquiry)
        .where(mine == user.company_id)
        .options(
            selectinload(Deal.enquiry).selectinload(Enquiry.buyer_company),
            selectinload(Deal.enquiry).selectinload(Enquiry.supplier_company),
        )
        .order_by(Deal.id.desc())
    )
    return [
        DealSummaryItem(
            id=d.id,
            enquiry_id=d.enquiry_id,
            status=d.status,
            enquiry_status=d.enquiry.status,
            other_company=(d.enquiry.supplier_company if buyer else d.enquiry.buyer_company).name,
            material_name=d.summary["material_name"],
            deal_value=d.deal_value or Decimal(0),
            platform_fee=d.platform_fee or Decimal(0),
            created_at=d.created_at,
        )
        for d in deals
    ]


# --- Ratings ------------------------------------------------------------------


def trust_score(db: Session, company_id: int) -> float | None:
    """Average of every rating the company has received (each rating = mean of its three 1–5 scores). Null if none."""
    avg = db.scalar(
        select(func.avg((Rating.quality + Rating.timeliness + Rating.communication) / 3.0)).where(Rating.to_company_id == company_id)
    )
    return None if avg is None else round(float(avg), 2)


def rate(db: Session, user: User, enquiry_id: int, data: RatingIn) -> Message:
    enquiry, side = get_party(db, user, enquiry_id)
    deal = _deal(db, enquiry.id)
    if deal is None or deal.status != DealStatus.completed:
        raise ServiceError(409, "You can rate the other company once the deal is marked delivered.")
    mine, theirs = (
        (enquiry.buyer_company_id, enquiry.supplier_company_id) if side == "buyer" else (enquiry.supplier_company_id, enquiry.buyer_company_id)
    )
    taken = select(Rating.id).where(Rating.deal_id == deal.id, Rating.from_company_id == mine)
    if db.scalar(taken) is not None:
        raise ServiceError(409, "Your company has already rated this deal.")
    db.add(Rating(deal_id=deal.id, from_company_id=mine, to_company_id=theirs, **data.model_dump()))
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ServiceError(409, "Your company has already rated this deal.")
    company = db.get(Company, theirs)
    if company is not None:
        company.trust_score = trust_score(db, theirs)
    return chat.post_system(db, user, enquiry, f"The {side} rated this deal.")


"""Deal room: enquiries, chat, quotes, calls, meetings, deal summary and ratings (P11–P13)."""
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

from ..models.enums import DealStatus, EnquiryStatus, FreightBy, QuoteStatus

Side = Literal["buyer", "supplier"]


class PartyCompany(BaseModel):
    id: int
    name: str
    city: str | None
    spcb_authorised: bool
    trust_score: float | None


class Contacts(BaseModel):
    """Login emails and phone of each company. Only sent once a quote is accepted (code.md §5)."""

    buyer_emails: list[str]
    supplier_emails: list[str]
    buyer_phone: str | None
    supplier_phone: str | None
    # wa.me link to the other company, with a message naming the enquiry. Without their phone, WhatsApp asks whom to send it to.
    whatsapp_url: str


class MessageOut(BaseModel):
    id: int
    enquiry_id: int
    sender_user_id: int
    sender_side: Side | None
    body: str
    is_system: bool
    attachment_name: str | None
    created_at: datetime


class QuoteIn(BaseModel):
    price_per_tonne: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    quantity_tonnes: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    freight_by: FreightBy
    valid_until: date


class QuoteOut(QuoteIn):
    id: int
    status: QuoteStatus
    created_at: datetime


class StatusIn(BaseModel):
    """Status changes a party makes by hand. Quote and Terms agreed are reached by accepting a quote or the deal summary."""

    status: Literal["sample_test", "delivered"]
    note: str | None = Field(default=None, max_length=2000)


class CallOut(BaseModel):
    room_name: str
    url: str


class MeetingIn(BaseModel):
    scheduled_at: AwareDatetime
    duration_minutes: int = Field(default=30, ge=15, le=240)


class MeetingOut(BaseModel):
    id: int
    scheduled_at: datetime
    duration_minutes: int
    room_name: str
    url: str


class DealTerms(BaseModel):
    quantity_tonnes: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    price_per_tonne: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    freight_by: FreightBy
    delivery_schedule: str = Field(max_length=2000)
    payment_terms: str = Field(max_length=2000)


class DealOut(BaseModel):
    id: int
    enquiry_id: int
    status: DealStatus
    material_name: str
    terms: DealTerms
    deal_value: Decimal
    platform_fee: Decimal
    platform_fee_percent: Decimal
    buyer_accepted: bool
    supplier_accepted: bool
    created_at: datetime
    agreed_at: datetime | None
    delivered_at: datetime | None


class RatingIn(BaseModel):
    quality: int = Field(ge=1, le=5)
    timeliness: int = Field(ge=1, le=5)
    communication: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


class RatingOut(RatingIn):
    id: int
    from_side: Side
    created_at: datetime


class EnquiryDetail(BaseModel):
    id: int
    status: EnquiryStatus
    created_at: datetime
    my_side: Side
    my_company_phone: str | None  # your own company's contact phone, so you can add or change it
    listing_id: int
    listing_title: str
    material_name: str
    is_hazardous: bool
    requirement_id: int | None
    requirement_quantity_tonnes_per_month: Decimal | None
    delivered_to: str | None
    buyer: PartyCompany
    supplier: PartyCompany
    contacts: Contacts | None
    quotes: list[QuoteOut]
    meetings: list[MeetingOut]
    deal: DealOut | None
    ratings: list[RatingOut]
    jitsi_domain: str


class EnquirySummary(BaseModel):
    id: int
    status: EnquiryStatus
    other_company: str
    material_name: str
    created_at: datetime
    last_message: str | None
    last_message_at: datetime | None
    unread_count: int


class DealSummaryItem(BaseModel):
    id: int
    enquiry_id: int
    status: DealStatus
    enquiry_status: EnquiryStatus
    other_company: str
    material_name: str
    deal_value: Decimal
    platform_fee: Decimal
    created_at: datetime


class SocketIn(BaseModel):
    """What a browser sends on the chat socket."""

    type: Literal["message", "read"]
    body: str | None = Field(default=None, min_length=1, max_length=5000)
    message_id: int | None = None

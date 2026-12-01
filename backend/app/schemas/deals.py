from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import Field

from ..models.enums import DealStatus, EnquiryStatus, FreightBy, QuoteStatus
from .common import ORMModel


class EnquiryCreate(ORMModel):
    listing_id: int
    requirement_id: int | None = None


class EnquiryRead(ORMModel):
    id: int
    listing_id: int
    requirement_id: int | None
    buyer_company_id: int
    supplier_company_id: int
    status: EnquiryStatus
    created_at: datetime


class MessageCreate(ORMModel):
    body: str = Field(min_length=1, max_length=5000)


class MessageRead(ORMModel):
    id: int
    enquiry_id: int
    sender_user_id: int
    body: str
    attachment_path: str | None
    created_at: datetime


class QuoteCreate(ORMModel):
    price_per_tonne: Decimal = Field(ge=0)
    quantity_tonnes: Decimal = Field(gt=0)
    freight_by: FreightBy
    valid_until: date


class QuoteRead(QuoteCreate):
    id: int
    enquiry_id: int
    status: QuoteStatus


class MeetingCreate(ORMModel):
    scheduled_at: datetime


class MeetingRead(ORMModel):
    id: int
    enquiry_id: int
    scheduled_at: datetime
    room_name: str
    created_by: int


class DealRead(ORMModel):
    id: int
    enquiry_id: int
    summary: dict[str, Any]
    buyer_accepted: bool
    supplier_accepted: bool
    deal_value: Decimal | None
    platform_fee: Decimal | None
    status: DealStatus


class RatingCreate(ORMModel):
    quality: int = Field(ge=1, le=5)
    timeliness: int = Field(ge=1, le=5)
    communication: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


class RatingRead(RatingCreate):
    id: int
    deal_id: int
    from_company_id: int
    to_company_id: int


class AlertRead(ORMModel):
    id: int
    user_id: int
    listing_id: int
    requirement_id: int
    seen: bool
    created_at: datetime

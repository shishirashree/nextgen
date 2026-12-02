from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..db import Base
from .accounts import Company
from .catalogue import Listing, Requirement
from .enums import DealStatus, EnquiryStatus, FreightBy, QuoteStatus


class Enquiry(Base):
    __tablename__ = "enquiries"

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    requirement_id: Mapped[int | None] = mapped_column(ForeignKey("requirements.id", ondelete="SET NULL"), index=True)
    buyer_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    supplier_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    status: Mapped[EnquiryStatus] = mapped_column(
        Enum(EnquiryStatus, name="enquiry_status"), default=EnquiryStatus.enquiry, server_default=EnquiryStatus.enquiry.value, index=True
    )
    # Shared by the enquiries a buyer sent together for a "Combined option" (one per supplier).
    group_id: Mapped[str | None] = mapped_column(String(32), index=True)
    # Random secret for this deal's call room. Made on the first call and reused, so both companies join the same room.
    call_secret: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    listing: Mapped[Listing] = relationship()
    requirement: Mapped[Requirement | None] = relationship()
    buyer_company: Mapped[Company] = relationship(foreign_keys=[buyer_company_id])
    supplier_company: Mapped[Company] = relationship(foreign_keys=[supplier_company_id])


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (Index("ix_messages_enquiry_created", "enquiry_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    enquiry_id: Mapped[int] = mapped_column(ForeignKey("enquiries.id", ondelete="CASCADE"))
    sender_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text)
    # System notes (quote sent, meeting scheduled, ...) are posted on behalf of the user who caused them.
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    attachment_path: Mapped[str | None] = mapped_column(Text)
    attachment_name: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EnquiryRead(Base):
    """The last message each user has seen in an enquiry; drives unread counts."""

    __tablename__ = "enquiry_reads"

    enquiry_id: Mapped[int] = mapped_column(ForeignKey("enquiries.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    last_read_message_id: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class Quote(Base):
    __tablename__ = "quotes"
    __table_args__ = (
        CheckConstraint("price_per_tonne >= 0", name="price_non_negative"),
        CheckConstraint("quantity_tonnes > 0", name="quantity_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    enquiry_id: Mapped[int] = mapped_column(ForeignKey("enquiries.id", ondelete="CASCADE"), index=True)
    price_per_tonne: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    quantity_tonnes: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    freight_by: Mapped[FreightBy] = mapped_column(Enum(FreightBy, name="freight_by"))
    valid_until: Mapped[date] = mapped_column(Date)
    status: Mapped[QuoteStatus] = mapped_column(
        Enum(QuoteStatus, name="quote_status"), default=QuoteStatus.sent, server_default=QuoteStatus.sent.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Meeting(Base):
    __tablename__ = "meetings"
    __table_args__ = (CheckConstraint("duration_minutes BETWEEN 15 AND 240", name="duration_range"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    enquiry_id: Mapped[int] = mapped_column(ForeignKey("enquiries.id", ondelete="CASCADE"), index=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30, server_default="30")
    room_name: Mapped[str] = mapped_column(String(200), unique=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Deal(Base):
    __tablename__ = "deals"
    __table_args__ = (
        CheckConstraint("deal_value IS NULL OR deal_value >= 0", name="value_non_negative"),
        CheckConstraint("platform_fee IS NULL OR platform_fee >= 0", name="fee_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    enquiry_id: Mapped[int] = mapped_column(ForeignKey("enquiries.id", ondelete="CASCADE"), unique=True)
    summary: Mapped[dict[str, Any]] = mapped_column(JSONB)
    buyer_accepted: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    supplier_accepted: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    deal_value: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    platform_fee: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    status: Mapped[DealStatus] = mapped_column(
        Enum(DealStatus, name="deal_status"), default=DealStatus.draft, server_default=DealStatus.draft.value, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    enquiry: Mapped[Enquiry] = relationship()


class Rating(Base):
    __tablename__ = "ratings"
    __table_args__ = (
        UniqueConstraint("deal_id", "from_company_id", name="uq_ratings_deal_from_company"),
        CheckConstraint("quality BETWEEN 1 AND 5", name="quality_1_5"),
        CheckConstraint("timeliness BETWEEN 1 AND 5", name="timeliness_1_5"),
        CheckConstraint("communication BETWEEN 1 AND 5", name="communication_1_5"),
        CheckConstraint("from_company_id <> to_company_id", name="not_self"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    deal_id: Mapped[int] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"))
    from_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"))
    to_company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    quality: Mapped[int] = mapped_column(Integer)
    timeliness: Mapped[int] = mapped_column(Integer)
    communication: Mapped[int] = mapped_column(Integer)
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (Index("ix_alerts_user_seen", "user_id", "seen"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    listing_id: Mapped[int] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    requirement_id: Mapped[int] = mapped_column(ForeignKey("requirements.id", ondelete="CASCADE"), index=True)
    seen: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

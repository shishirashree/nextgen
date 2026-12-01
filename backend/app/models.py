"""SQLAlchemy models. Spatial columns use PostGIS geography(Point, 4326)."""
from datetime import datetime

from geoalchemy2 import Geography
from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ROLES = ("supplier", "buyer", "reviewer")
REQUEST_STATUSES = ("pending", "accepted", "rejected", "completed")
REVIEW_STATUSES = (
    "review_pending",
    "information_complete",
    "more_information_required",
    "lab_verification_recommended",
)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint(f"role IN {ROLES}", name="ck_users_role"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(160))
    organization: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
    phone: Mapped[str | None] = mapped_column(String(40))
    preferences: Mapped[dict] = mapped_column(JSON, default=dict)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)

    facilities: Mapped[list["IndustrialFacility"]] = relationship(back_populates="owner")


class IndustrialFacility(TimestampMixin, Base):
    __tablename__ = "industrial_facilities"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    industry_type: Mapped[str] = mapped_column(String(120))
    facility_kind: Mapped[str] = mapped_column(String(20), default="supplier")  # supplier | buyer | both
    city: Mapped[str] = mapped_column(String(120))
    address: Mapped[str | None] = mapped_column(String(300))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    location = mapped_column(Geography(geometry_type="POINT", srid=4326), nullable=False)
    coordinates_note: Mapped[str | None] = mapped_column(String(200))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)

    owner: Mapped[User | None] = relationship(back_populates="facilities")


class MaterialCategory(Base):
    __tablename__ = "material_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    family: Mapped[str] = mapped_column(String(60))  # e.g. coal-ash, slag, biomass, metal, energy
    description: Mapped[str | None] = mapped_column(Text)


class MaterialListing(TimestampMixin, Base):
    __tablename__ = "material_listings"
    __table_args__ = (
        CheckConstraint("quantity_tonnes >= 0", name="ck_listing_qty"),
        CheckConstraint("price_per_tonne >= 0", name="ck_listing_price"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    facility_id: Mapped[int] = mapped_column(ForeignKey("industrial_facilities.id", ondelete="CASCADE"))
    category_id: Mapped[int] = mapped_column(ForeignKey("material_categories.id"))
    name: Mapped[str] = mapped_column(String(200))
    source_industry: Mapped[str] = mapped_column(String(160))
    quantity_tonnes: Mapped[float] = mapped_column(Float)
    price_per_tonne: Mapped[float] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)
    physical_state: Mapped[str | None] = mapped_column(String(40))
    contact_name: Mapped[str | None] = mapped_column(String(160))
    contact_email: Mapped[str | None] = mapped_column(String(200))
    contact_phone: Mapped[str | None] = mapped_column(String(40))
    documents: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(20), default="active")
    review_status: Mapped[str] = mapped_column(String(40), default="review_pending")
    ai_normalized: Mapped[dict | None] = mapped_column(JSON)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)

    supplier: Mapped[User] = relationship()
    facility: Mapped[IndustrialFacility] = relationship()
    category: Mapped[MaterialCategory] = relationship()
    specifications: Mapped[list["MaterialSpecification"]] = relationship(
        back_populates="listing", cascade="all, delete-orphan", order_by="MaterialSpecification.id"
    )
    reviews: Mapped[list["TechnicalReview"]] = relationship(
        back_populates="listing", cascade="all, delete-orphan", order_by="TechnicalReview.created_at.desc()"
    )


class MaterialSpecification(Base):
    """Key/value technical specs. Only values actually supplied are stored — never inferred."""

    __tablename__ = "material_specifications"
    __table_args__ = (UniqueConstraint("listing_id", "key", name="uq_spec_listing_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("material_listings.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = mapped_column(String(60))  # moisture_pct | purity_pct | chemical_composition | ...
    value_num: Mapped[float | None] = mapped_column(Float)
    value_text: Mapped[str | None] = mapped_column(Text)
    unit: Mapped[str | None] = mapped_column(String(20))

    listing: Mapped[MaterialListing] = relationship(back_populates="specifications")


class BuyerRequirement(TimestampMixin, Base):
    __tablename__ = "buyer_requirements"
    __table_args__ = (
        CheckConstraint("quantity_tonnes > 0", name="ck_req_qty"),
        CheckConstraint("radius_km > 0", name="ck_req_radius"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("material_categories.id"))
    material_text: Mapped[str] = mapped_column(String(200))
    quantity_tonnes: Mapped[float] = mapped_column(Float)
    max_price_per_tonne: Mapped[float | None] = mapped_column(Float)
    location_name: Mapped[str] = mapped_column(String(200))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    location = mapped_column(Geography(geometry_type="POINT", srid=4326), nullable=False)
    radius_km: Mapped[float] = mapped_column(Float, default=100)
    application: Mapped[str | None] = mapped_column(String(200))
    required_specs: Mapped[dict] = mapped_column(JSON, default=dict)
    additional_requirements: Mapped[str | None] = mapped_column(Text)
    include_related: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_partial: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="active")
    ai_normalized: Mapped[dict | None] = mapped_column(JSON)
    match_summary: Mapped[dict | None] = mapped_column(JSON)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)

    buyer: Mapped[User] = relationship()
    category: Mapped[MaterialCategory | None] = relationship()
    matches: Mapped[list["MatchResult"]] = relationship(
        back_populates="requirement", cascade="all, delete-orphan", order_by="MatchResult.score.desc()"
    )


class MatchResult(Base):
    __tablename__ = "match_results"
    __table_args__ = (UniqueConstraint("requirement_id", "listing_id", name="uq_match_req_listing"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    requirement_id: Mapped[int] = mapped_column(ForeignKey("buyer_requirements.id", ondelete="CASCADE"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("material_listings.id", ondelete="CASCADE"), index=True)
    score: Mapped[float] = mapped_column(Float)
    breakdown: Mapped[dict] = mapped_column(JSON)
    reasons: Mapped[list] = mapped_column(JSON)
    missing_info: Mapped[list] = mapped_column(JSON)
    label: Mapped[str] = mapped_column(String(60))
    straight_line_km: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    requirement: Mapped[BuyerRequirement] = relationship(back_populates="matches")
    listing: Mapped[MaterialListing] = relationship()


class ConnectionRequest(TimestampMixin, Base):
    __tablename__ = "connection_requests"
    __table_args__ = (
        CheckConstraint(f"status IN {REQUEST_STATUSES}", name="ck_request_status"),
        CheckConstraint("quantity_tonnes > 0", name="ck_request_qty"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("material_listings.id", ondelete="CASCADE"))
    requirement_id: Mapped[int | None] = mapped_column(ForeignKey("buyer_requirements.id", ondelete="SET NULL"))
    quantity_tonnes: Mapped[float] = mapped_column(Float)
    application: Mapped[str | None] = mapped_column(String(200))
    message: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    supplier_response: Mapped[str | None] = mapped_column(Text)
    estimate_snapshot: Mapped[dict | None] = mapped_column(JSON)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)

    buyer: Mapped[User] = relationship(foreign_keys=[buyer_id])
    supplier: Mapped[User] = relationship(foreign_keys=[supplier_id])
    listing: Mapped[MaterialListing] = relationship()


class TechnicalReview(Base):
    __tablename__ = "technical_reviews"
    __table_args__ = (CheckConstraint(f"status IN {REVIEW_STATUSES}", name="ck_review_status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("material_listings.id", ondelete="CASCADE"), index=True)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(40))
    notes: Mapped[str | None] = mapped_column(Text)
    missing_fields: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    listing: Mapped[MaterialListing] = relationship(back_populates="reviews")
    reviewer: Mapped[User] = relationship()


class FreightSetting(TimestampMixin, Base):
    """Freight-rate assumption. user_id NULL = platform default; otherwise a per-user override."""

    __tablename__ = "freight_settings"
    __table_args__ = (CheckConstraint("rate_per_tonne_km >= 0", name="ck_freight_rate"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    rate_per_tonne_km: Mapped[float] = mapped_column(Float)
    label: Mapped[str] = mapped_column(String(200), default="Demonstration assumption")


class SavedSupplier(Base):
    __tablename__ = "saved_suppliers"
    __table_args__ = (UniqueConstraint("buyer_id", "listing_id", name="uq_saved"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("material_listings.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

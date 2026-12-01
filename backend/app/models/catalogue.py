from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..db import Base
from .accounts import Facility
from .enums import ListingStatus, RequirementStatus, SourceType


class DataSource(Base):
    """Provenance for every public number (code.md §4.2)."""

    __tablename__ = "data_sources"
    __table_args__ = (CheckConstraint("source_year BETWEEN 1990 AND 2100", name="source_year_range"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    source_type: Mapped[SourceType] = mapped_column(Enum(SourceType, name="source_type"))
    source_url: Mapped[str] = mapped_column(Text)
    source_year: Mapped[int | None] = mapped_column(Integer)
    notes: Mapped[str | None] = mapped_column(Text)


class Material(Base):
    __tablename__ = "materials"
    __table_args__ = (Index("ix_materials_aliases_gin", "aliases", postgresql_using="gin"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(160), unique=True)
    category: Mapped[str] = mapped_column(String(120), index=True)
    is_hazardous: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list, server_default="{}")


class Listing(Base):
    __tablename__ = "listings"
    __table_args__ = (
        CheckConstraint("quantity_tonnes_per_month IS NULL OR quantity_tonnes_per_month >= 0", name="quantity_non_negative"),
        CheckConstraint("price_per_tonne IS NULL OR price_per_tonne >= 0", name="price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    facility_id: Mapped[int] = mapped_column(ForeignKey("facilities.id", ondelete="CASCADE"), index=True)
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    quantity_tonnes_per_month: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    price_per_tonne: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    composition: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    properties: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    is_hazardous: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    status: Mapped[ListingStatus] = mapped_column(
        Enum(ListingStatus, name="listing_status"), default=ListingStatus.draft, server_default=ListingStatus.draft.value, index=True
    )
    data_source_id: Mapped[int | None] = mapped_column(ForeignKey("data_sources.id", ondelete="SET NULL"), index=True)
    document_path: Mapped[str | None] = mapped_column(Text)
    # The reviewed AI extraction this listing was published from; keeps the source snippets (§4.8).
    extraction_id: Mapped[int | None] = mapped_column(ForeignKey("extractions.id", ondelete="SET NULL"), index=True)
    # The supplier lets buyers combine this listing with others to cover a larger need ("Combined option").
    allow_cluster_pooling: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    # Months of the year (1–12) the by-product is available, e.g. seasonal crop residue. Null = not provided.
    available_months: Mapped[list[int] | None] = mapped_column(ARRAY(SmallInteger))
    photo_path: Mapped[str | None] = mapped_column(Text)  # file in UPLOAD_DIR, never in the DB
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    facility: Mapped[Facility] = relationship()
    material: Mapped[Material] = relationship()
    data_source: Mapped[DataSource | None] = relationship()


class Requirement(Base):
    __tablename__ = "requirements"
    __table_args__ = (
        CheckConstraint("quantity_tonnes_per_month > 0", name="quantity_positive"),
        CheckConstraint("max_distance_km > 0", name="distance_positive"),
        CheckConstraint("max_price_per_tonne IS NULL OR max_price_per_tonne >= 0", name="price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    facility_id: Mapped[int] = mapped_column(ForeignKey("facilities.id", ondelete="CASCADE"), index=True)
    material_id: Mapped[int | None] = mapped_column(ForeignKey("materials.id"), index=True)
    # What the buyer asked for, as typed. material_id is set only when it names a catalogue material.
    material_name: Mapped[str | None] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(120), index=True)
    quantity_tonnes_per_month: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    max_price_per_tonne: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    max_distance_km: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    spec: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    status: Mapped[RequirementStatus] = mapped_column(
        Enum(RequirementStatus, name="requirement_status"), default=RequirementStatus.open, server_default=RequirementStatus.open.value, index=True
    )
    # The reviewed requirement-spec extraction this was posted from; keeps the source snippets (§4.8).
    extraction_id: Mapped[int | None] = mapped_column(ForeignKey("extractions.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    facility: Mapped[Facility] = relationship()
    material: Mapped[Material | None] = relationship()


class Extraction(Base):
    """AI-extracted fields from an uploaded document. A suggestion until a user reviews it (§4.8)."""

    __tablename__ = "extractions"

    id: Mapped[int] = mapped_column(primary_key=True)
    uploaded_by: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    original_filename: Mapped[str] = mapped_column(String(255))
    document_path: Mapped[str] = mapped_column(Text)
    doc_type: Mapped[str] = mapped_column(String(60))
    fields: Mapped[dict[str, Any]] = mapped_column(JSONB)
    source_snippets: Mapped[dict[str, Any]] = mapped_column(JSONB)
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReusePathway(Base):
    """A documented reuse of a material category, from a reference source (data/reuse_pathways.csv).
    An idea for the supplier to explore, never a recipe or a compatibility verdict."""

    __tablename__ = "reuse_pathways"
    __table_args__ = (
        UniqueConstraint("material_category", "use_case", "receiving_industry", "reference_url", name="uq_reuse_pathways_row"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    material_category: Mapped[str] = mapped_column(String(120), index=True)
    use_case: Mapped[str] = mapped_column(Text)
    receiving_industry: Mapped[str] = mapped_column(String(160))
    reference_url: Mapped[str] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)

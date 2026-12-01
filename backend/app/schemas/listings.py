"""Supplier-owned by-product listings (P6)."""
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from ..models.enums import ListingStatus
from .catalogue import DataSourceRead
from .common import ORMModel
from .extraction import Component, Scalar

# Suppliers move their own listings between these; unclaimed_public is reserved for imported public data.
SupplierStatus = Literal["draft", "active", "closed"]


class ListingContent(BaseModel):
    """What a supplier fills in, by hand or from a reviewed document. Missing values stay null."""

    facility_id: int
    material_name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=120)
    title: str | None = Field(default=None, max_length=255)
    quantity_tonnes_per_month: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=3)
    price_per_tonne: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    composition: list[Component] = []
    composition_notes: str | None = Field(default=None, max_length=2000)
    properties: dict[str, Scalar] = {}
    is_hazardous: bool
    allow_cluster_pooling: bool = True  # buyers may combine this listing with others to cover a larger need

    @field_validator("material_name", "category", "title", "composition_notes", mode="before")
    @classmethod
    def strip(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip() or None
        return v

    @field_validator("properties", mode="before")
    @classmethod
    def drop_empty_properties(cls, v: object) -> object:
        """A property with no value is simply not provided."""
        if isinstance(v, dict):
            return {k.strip(): val for k, val in v.items() if k.strip() and val is not None and val != ""}
        return v


class ListingCreateIn(ListingContent):
    status: Literal["draft", "active"] = "draft"
    # A reviewed extraction from POST /extract; its file becomes the listing's document.
    extraction_id: int | None = None


class ListingUpdateIn(ListingContent):
    status: SupplierStatus


class ListingStatusIn(BaseModel):
    status: SupplierStatus


class SupplierListingRead(ORMModel):
    id: int
    facility_id: int
    facility_name: str
    title: str
    material_name: str
    material_category: str
    quantity_tonnes_per_month: Decimal | None
    price_per_tonne: Decimal | None
    composition: list[Component]
    composition_notes: str | None
    properties: dict[str, Scalar]
    is_hazardous: bool
    allow_cluster_pooling: bool
    available_months: list[int] | None
    status: ListingStatus
    has_document: bool
    has_photo: bool
    no_lab_report: bool
    extraction_id: int | None
    source: DataSourceRead | None
    created_at: datetime

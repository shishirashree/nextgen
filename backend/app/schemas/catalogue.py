from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import Field

from ..models.enums import ListingStatus, RequirementStatus, SourceType
from .common import ORMModel


class DataSourceBase(ORMModel):
    source_type: SourceType
    source_url: str = Field(min_length=4)
    source_year: int | None = Field(default=None, ge=1990, le=2100)
    notes: str | None = None


class DataSourceCreate(DataSourceBase):
    pass


class DataSourceRead(DataSourceBase):
    id: int


class MaterialBase(ORMModel):
    name: str = Field(min_length=2, max_length=160)
    category: str = Field(min_length=2, max_length=120)
    is_hazardous: bool = False
    aliases: list[str] = Field(default_factory=list)


class MaterialCreate(MaterialBase):
    pass


class MaterialRead(MaterialBase):
    id: int


class ListingBase(ORMModel):
    facility_id: int
    material_id: int
    title: str = Field(min_length=2, max_length=255)
    # Missing values stay null and are shown as "Not provided" — never guessed.
    quantity_tonnes_per_month: Decimal | None = Field(default=None, ge=0)
    price_per_tonne: Decimal | None = Field(default=None, ge=0)
    composition: dict[str, Any] | None = None
    properties: dict[str, Any] | None = None
    is_hazardous: bool = False
    data_source_id: int | None = None


class ListingCreate(ListingBase):
    status: ListingStatus = ListingStatus.draft


class ListingUpdate(ORMModel):
    title: str | None = Field(default=None, min_length=2, max_length=255)
    quantity_tonnes_per_month: Decimal | None = Field(default=None, ge=0)
    price_per_tonne: Decimal | None = Field(default=None, ge=0)
    composition: dict[str, Any] | None = None
    properties: dict[str, Any] | None = None
    is_hazardous: bool | None = None
    status: ListingStatus | None = None


class ListingRead(ListingBase):
    id: int
    status: ListingStatus
    document_path: str | None
    created_at: datetime


class RequirementBase(ORMModel):
    facility_id: int
    material_id: int | None = None
    category: str = Field(min_length=2, max_length=120)
    quantity_tonnes_per_month: Decimal = Field(gt=0)
    max_price_per_tonne: Decimal | None = Field(default=None, ge=0)
    max_distance_km: Decimal = Field(gt=0)
    spec: dict[str, Any] | None = None


class RequirementCreate(RequirementBase):
    pass


class RequirementRead(RequirementBase):
    id: int
    status: RequirementStatus
    created_at: datetime


class ExtractionCreate(ORMModel):
    document_path: str
    doc_type: str = Field(min_length=2, max_length=60)
    fields: dict[str, Any]
    source_snippets: dict[str, Any]


class ExtractionRead(ExtractionCreate):
    id: int
    reviewed: bool

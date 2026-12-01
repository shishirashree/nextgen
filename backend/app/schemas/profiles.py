from decimal import Decimal
from typing import Any

from pydantic import EmailStr, Field

from ..models.enums import ListingStatus
from .accounts import CompanyRead, FacilityRead
from .catalogue import DataSourceRead
from .common import ORMModel


class PublicListing(ORMModel):
    id: int
    facility_id: int
    title: str
    material_name: str
    material_category: str
    quantity_tonnes_per_month: Decimal | None
    composition: dict[str, Any] | None
    is_hazardous: bool
    status: ListingStatus
    source: DataSourceRead | None


class PublicProfile(ORMModel):
    company: CompanyRead
    facilities: list[FacilityRead]
    listings: list[PublicListing]


class ClaimRulesUpdate(ORMModel):
    email_domain: str | None = Field(default=None, max_length=255)
    approved_email: EmailStr | None = None


class ClaimRules(ORMModel):
    company_id: int
    email_domain: str | None
    approved_email: str | None

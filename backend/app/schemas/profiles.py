from datetime import datetime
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


# --- /companies/{id}: one company's profile page (P14) ---------------------------


class ProfileFacility(ORMModel):
    id: int
    name: str
    city: str | None
    address: str | None  # public-record address for unclaimed profiles only


class ProfileListing(ORMModel):
    """Active listings of a claimed company, or the public-record listings of an unclaimed one."""

    id: int
    title: str
    material_name: str
    material_category: str
    quantity_tonnes_per_month: Decimal | None
    price_per_tonne: Decimal | None
    composition_notes: str | None
    is_hazardous: bool
    status: ListingStatus
    source: DataSourceRead | None


class RatingSummary(ORMModel):
    count: int
    quality: float | None
    timeliness: float | None
    communication: float | None


class ReceivedRating(ORMModel):
    quality: int
    timeliness: int
    communication: int
    comment: str | None
    created_at: datetime


class CompanyProfile(ORMModel):
    company: CompanyRead
    facilities: list[ProfileFacility]
    listings: list[ProfileListing]
    sources: list[DataSourceRead]  # every public record behind this profile
    open_requirements: int
    rating_summary: RatingSummary
    ratings: list[ReceivedRating]  # latest first, without the rater's name

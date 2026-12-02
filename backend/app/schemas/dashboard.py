from decimal import Decimal

from pydantic import BaseModel

from .accounts import CompanyRead, FacilityRead


class SupplierOverview(BaseModel):
    company: CompanyRead
    facility: FacilityRead | None
    listings: int
    enquiries: int
    deals: int


class BuyerOverview(BaseModel):
    company: CompanyRead
    facility: FacilityRead | None
    requirements: int
    enquiries: int
    deals: int


class PublicStats(BaseModel):
    active_listings: int
    open_requirements: int
    companies_joined: int
    public_profiles: int
    tonnes_delivered: Decimal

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

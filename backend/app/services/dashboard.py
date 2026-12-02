"""Counts shown on the supplier and buyer dashboard tabs, and the public counts on the landing page."""
from decimal import Decimal

from sqlalchemy import Numeric, func, select
from sqlalchemy.orm import Session

from ..models import Company, Deal, Enquiry, Facility, Listing, Requirement
from ..models.enums import DealStatus, ListingStatus, RequirementStatus


def supplier_counts(db: Session, company_id: int) -> dict[str, int]:
    listings = db.scalar(select(func.count(Listing.id)).join(Facility).where(Facility.company_id == company_id)) or 0
    enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.supplier_company_id == company_id)) or 0
    deals = db.scalar(select(func.count(Deal.id)).join(Enquiry).where(Enquiry.supplier_company_id == company_id)) or 0
    return {"listings": listings, "enquiries": enquiries, "deals": deals}


def buyer_counts(db: Session, company_id: int) -> dict[str, int]:
    requirements = db.scalar(select(func.count(Requirement.id)).join(Facility).where(Facility.company_id == company_id)) or 0
    enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.buyer_company_id == company_id)) or 0
    deals = db.scalar(select(func.count(Deal.id)).join(Enquiry).where(Enquiry.buyer_company_id == company_id)) or 0
    return {"requirements": requirements, "enquiries": enquiries, "deals": deals}


def public_counts(db: Session) -> dict[str, int | Decimal]:
    """Live totals for the landing page. Only counts and a sum; no company is named."""
    delivered = Deal.summary["quantity_tonnes"].astext.cast(Numeric)
    return {
        "active_listings": db.scalar(select(func.count(Listing.id)).where(Listing.status == ListingStatus.active)) or 0,
        "open_requirements": db.scalar(select(func.count(Requirement.id)).where(Requirement.status == RequirementStatus.open)) or 0,
        "companies_joined": db.scalar(select(func.count(Company.id)).where(Company.claimed.is_(True))) or 0,
        "public_profiles": db.scalar(select(func.count(Company.id)).where(Company.claimed.is_(False))) or 0,
        "tonnes_delivered": db.scalar(select(func.coalesce(func.sum(delivered), 0)).where(Deal.status == DealStatus.completed)) or Decimal(0),
    }

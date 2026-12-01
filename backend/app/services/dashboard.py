"""Counts shown on the supplier and buyer dashboard tabs."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Deal, Enquiry, Facility, Listing, Requirement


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

"""Deal flow between a buyer and a supplier. P10: a buyer requests a quote from a match."""
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import Enquiry, EnquiryStatus, Facility, Listing, ListingStatus, User
from .errors import ServiceError
from .requirements import get_own as get_own_requirement


def request_quote(db: Session, user: User, listing_id: int, requirement_id: int) -> Enquiry:
    """Open an enquiry for a listing against one of the buyer's requirements. Asking twice returns the same enquiry."""
    requirement = get_own_requirement(db, user, requirement_id)
    listing = db.scalar(
        select(Listing).where(Listing.id == listing_id).options(selectinload(Listing.facility).selectinload(Facility.company))
    )
    if listing is None or listing.status not in (ListingStatus.active, ListingStatus.unclaimed_public):
        raise ServiceError(404, "Listing not found.")
    if listing.status == ListingStatus.unclaimed_public or not listing.facility.company.claimed:
        raise ServiceError(409, "This company hasn't joined SymbioMatch yet, so it can't receive quote requests. Invite them instead.")
    if listing.facility.company_id == requirement.facility.company_id:
        raise ServiceError(422, "You can't request a quote from your own company.")

    existing = db.scalar(select(Enquiry).where(Enquiry.listing_id == listing.id, Enquiry.requirement_id == requirement.id))
    if existing is not None:
        return existing
    enquiry = Enquiry(
        listing_id=listing.id,
        requirement_id=requirement.id,
        buyer_company_id=requirement.facility.company_id,
        supplier_company_id=listing.facility.company_id,
        status=EnquiryStatus.enquiry,
    )
    db.add(enquiry)
    db.commit()
    return enquiry

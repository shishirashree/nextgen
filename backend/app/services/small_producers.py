"""Small producers and farmer groups (P18): a listing in a few taps, without an SDS.

The listing goes live straight away with no price (price on request) and is marked
"No lab report — sample test needed" for buyers until a test report is attached.
"""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Company, Facility, Listing, ListingStatus, User
from ..schemas.small_producers import SimpleListingIn
from . import listings, matching
from .facilities import company_id
from .materials import get_or_create_material

CATEGORY = "Agricultural residue"
SIMPLE_MATERIALS: dict[str, str] = {
    "rice_husk": "Rice husk",
    "coconut_husk": "Coconut husk",
    "coffee_husk": "Coffee husk",
    "bagasse": "Bagasse",
    "areca_husk": "Areca husk",
}
SAME_PLACE_METRES = 200  # a pickup point this close to an existing facility reuses it


def material_name(data: SimpleListingIn) -> str:
    return data.other_name if data.material == "other" and data.other_name else SIMPLE_MATERIALS[data.material]


def pickup_facility(db: Session, user: User, data: SimpleListingIn, name: str) -> Facility:
    """The company's facility at the pickup point, or a new one there."""
    own = company_id(user)
    point = data.pickup.to_wkb()
    existing = db.scalar(
        select(Facility)
        .where(Facility.company_id == own, Facility.location.is_not(None), func.ST_DWithin(Facility.location, point, SAME_PLACE_METRES))
        .order_by(func.ST_Distance(Facility.location, point))
        .limit(1)
    )
    if existing is not None:
        return existing
    company = db.get(Company, own)
    facility = Facility(company_id=own, name=f"Pickup point – {name}", city=company.city if company else None, location=point)
    db.add(facility)
    db.flush()
    return facility


def create_simple_listing(db: Session, user: User, data: SimpleListingIn) -> Listing:
    name = material_name(data)
    material = get_or_create_material(db, name, CATEGORY, False)
    listing = Listing(
        facility_id=pickup_facility(db, user, data, name).id,
        material_id=material.id,
        title=name,
        quantity_tonnes_per_month=data.tonnes_per_month,
        price_per_tonne=None,
        is_hazardous=False,
        status=ListingStatus.active,
        allow_cluster_pooling=True,
        available_months=data.available_months,
    )
    db.add(listing)
    db.commit()
    saved = listings.get_own(db, user, listing.id)
    matching.alert_buyers(db, saved)
    return saved

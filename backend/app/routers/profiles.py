from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user, require_role
from ..models import Company, Listing, User
from ..schemas.accounts import CompanyRead, FacilityRead
from ..schemas.catalogue import DataSourceRead
from ..schemas.profiles import ClaimRules, ClaimRulesUpdate, CompanyProfile, PublicListing, PublicProfile
from ..services import public_profiles as svc
from ..services.errors import ServiceError

router = APIRouter(tags=["public profiles"])


def _listing(listing: Listing) -> PublicListing:
    return PublicListing(
        id=listing.id,
        facility_id=listing.facility_id,
        title=listing.title,
        material_name=listing.material.name,
        material_category=listing.material.category,
        quantity_tonnes_per_month=listing.quantity_tonnes_per_month,
        composition=listing.composition,
        is_hazardous=listing.is_hazardous,
        status=listing.status,
        source=DataSourceRead.model_validate(listing.data_source) if listing.data_source else None,
    )


def _profiles(db: Session, companies: list[Company]) -> list[PublicProfile]:
    by_company: dict[int, list[PublicListing]] = {c.id: [] for c in companies}
    for listing in svc.public_listings(db, list(by_company)):
        by_company[listing.facility.company_id].append(_listing(listing))
    return [
        PublicProfile(
            company=CompanyRead.model_validate(c),
            facilities=[FacilityRead.model_validate(f) for f in c.facilities],
            listings=by_company[c.id],
        )
        for c in companies
    ]


@router.get("/profiles", response_model=list[PublicProfile])
def list_profiles(city: str | None = None, db: Session = Depends(get_db)) -> list[PublicProfile]:
    """Unclaimed company profiles built from public records."""
    return _profiles(db, svc.list_unclaimed(db, city))


@router.get("/profiles/{company_id}", response_model=PublicProfile)
def get_profile(company_id: int, db: Session = Depends(get_db)) -> PublicProfile:
    try:
        return _profiles(db, [svc.get_unclaimed(db, company_id)])[0]
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/companies/{company_id}", response_model=CompanyProfile)
def company_profile(company_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)) -> CompanyProfile:
    """Any company's profile for logged-in users: info, listings with sources, trust score and ratings received."""
    try:
        return svc.company_profile(db, company_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/profiles/{company_id}/claim", response_model=CompanyRead)
def claim(company_id: int, user: User = Depends(require_role("supplier")), db: Session = Depends(get_db)) -> CompanyRead:
    try:
        return CompanyRead.model_validate(svc.claim_profile(db, company_id, user))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.put("/admin/profiles/{company_id}/claim-rules", response_model=ClaimRules)
def set_claim_rules(
    company_id: int, body: ClaimRulesUpdate, _: User = Depends(require_role("admin")), db: Session = Depends(get_db)
) -> ClaimRules:
    try:
        c = svc.set_claim_rules(db, company_id, body.email_domain, body.approved_email)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return ClaimRules(company_id=c.id, email_domain=c.email_domain, approved_email=c.claim_approved_email)

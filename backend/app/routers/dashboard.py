from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import Company, User
from ..schemas.accounts import CompanyRead, FacilityRead
from ..schemas.dashboard import BuyerOverview, SupplierOverview
from ..services import dashboard as dashboard_service
from ..services.errors import ServiceError
from ..services.facilities import own_facilities
from ..services.auth import primary_facility

router = APIRouter(tags=["dashboard"])


def _company(db: Session, user: User) -> Company:
    company = db.get(Company, user.company_id) if user.company_id else None
    if company is None:
        raise HTTPException(404, "Your account is not linked to a company.")
    return company


@router.get("/supplier/overview", response_model=SupplierOverview)
def supplier_overview(user: User = Depends(require_role("supplier")), db: Session = Depends(get_db)) -> SupplierOverview:
    company = _company(db, user)
    facility = primary_facility(db, company.id)
    return SupplierOverview(
        company=CompanyRead.model_validate(company),
        facility=FacilityRead.model_validate(facility) if facility else None,
        **dashboard_service.supplier_counts(db, company.id),
    )


@router.get("/buyer/overview", response_model=BuyerOverview)
def buyer_overview(user: User = Depends(require_role("buyer")), db: Session = Depends(get_db)) -> BuyerOverview:
    company = _company(db, user)
    facility = primary_facility(db, company.id)
    return BuyerOverview(
        company=CompanyRead.model_validate(company),
        facility=FacilityRead.model_validate(facility) if facility else None,
        **dashboard_service.buyer_counts(db, company.id),
    )


@router.get("/facilities", response_model=list[FacilityRead])
def my_facilities(user: User = Depends(require_role("supplier", "buyer")), db: Session = Depends(get_db)) -> list[FacilityRead]:
    """Facilities of the logged-in user's company."""
    try:
        return [FacilityRead.model_validate(f) for f in own_facilities(db, user)]
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

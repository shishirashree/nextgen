from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import Requirement, User
from ..schemas.requirements import (
    BuyerRequirementRead,
    RequirementCreateIn,
    RequirementStatusIn,
    RequirementUpdateIn,
    SpecRange,
)
from ..services import requirements as svc
from ..services.errors import ServiceError

router = APIRouter(tags=["requirements"])
buyer = require_role("buyer")


def _read(r: Requirement) -> BuyerRequirementRead:
    return BuyerRequirementRead(
        id=r.id,
        facility_id=r.facility_id,
        facility_name=r.facility.name,
        material_id=r.material_id,
        material_name=r.material_name,
        category=r.category,
        quantity_tonnes_per_month=r.quantity_tonnes_per_month,
        max_price_per_tonne=r.max_price_per_tonne,
        max_distance_km=r.max_distance_km,
        spec={k: SpecRange.model_validate(v) for k, v in (r.spec or {}).items()},
        status=r.status,
        extraction_id=r.extraction_id,
        created_at=r.created_at,
    )


@router.get("/requirements", response_model=list[BuyerRequirementRead])
def list_requirements(user: User = Depends(buyer), db: Session = Depends(get_db)) -> list[BuyerRequirementRead]:
    try:
        return [_read(r) for r in svc.list_own(db, user)]
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/requirements", response_model=BuyerRequirementRead, status_code=201)
def create_requirement(body: RequirementCreateIn, user: User = Depends(buyer), db: Session = Depends(get_db)) -> BuyerRequirementRead:
    try:
        return _read(svc.create(db, user, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/requirements/{requirement_id}", response_model=BuyerRequirementRead)
def get_requirement(requirement_id: int, user: User = Depends(buyer), db: Session = Depends(get_db)) -> BuyerRequirementRead:
    try:
        return _read(svc.get_own(db, user, requirement_id))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.put("/requirements/{requirement_id}", response_model=BuyerRequirementRead)
def update_requirement(
    requirement_id: int, body: RequirementUpdateIn, user: User = Depends(buyer), db: Session = Depends(get_db)
) -> BuyerRequirementRead:
    try:
        return _read(svc.update(db, user, requirement_id, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.patch("/requirements/{requirement_id}/status", response_model=BuyerRequirementRead)
def set_requirement_status(
    requirement_id: int, body: RequirementStatusIn, user: User = Depends(buyer), db: Session = Depends(get_db)
) -> BuyerRequirementRead:
    try:
        return _read(svc.set_status(db, user, requirement_id, body.status))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.delete("/requirements/{requirement_id}", status_code=204)
def delete_requirement(requirement_id: int, user: User = Depends(buyer), db: Session = Depends(get_db)) -> Response:
    try:
        svc.delete(db, user, requirement_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return Response(status_code=204)

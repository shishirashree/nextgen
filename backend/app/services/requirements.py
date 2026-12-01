"""Buyer requirements: create, read, update, open/close, delete.

A buyer only ever sees and changes requirements at their own company's facilities;
anything else is reported as "not found".
"""
from typing import Any

from sqlalchemy import Select, exists, select
from sqlalchemy.orm import Session, selectinload

from ..models import Enquiry, Facility, Requirement, RequirementStatus, User
from ..schemas.requirements import RequirementContent, RequirementCreateIn, RequirementUpdateIn, SpecRange
from . import matching
from .errors import ServiceError
from .extraction import reviewed_extraction
from .facilities import company_id, own_facility
from .materials import find_material


def spec_json(spec: dict[str, SpecRange]) -> dict[str, Any] | None:
    """Stored as {"moisture_pct": {"max": 10}}; unset bounds are left out. Null when empty."""
    return {k: r.model_dump(exclude_none=True) for k, r in spec.items()} or None


def _query(user: User) -> Select[tuple[Requirement]]:
    return (
        select(Requirement)
        .join(Facility)
        .where(Facility.company_id == company_id(user))
        .options(selectinload(Requirement.facility), selectinload(Requirement.material))
    )


def list_own(db: Session, user: User) -> list[Requirement]:
    return list(db.scalars(_query(user).order_by(Requirement.created_at.desc(), Requirement.id.desc())))


def get_own(db: Session, user: User, requirement_id: int) -> Requirement:
    requirement = db.scalar(_query(user).where(Requirement.id == requirement_id))
    if requirement is None:
        raise ServiceError(404, "Requirement not found.")
    return requirement


def _apply(db: Session, user: User, requirement: Requirement, body: RequirementContent) -> None:
    own_facility(db, user, body.facility_id)
    material = find_material(db, body.material_name) if body.material_name else None
    requirement.facility_id = body.facility_id
    requirement.material_name = body.material_name
    requirement.material_id = material.id if material else None
    requirement.category = body.category
    requirement.quantity_tonnes_per_month = body.quantity_tonnes_per_month
    requirement.max_price_per_tonne = body.max_price_per_tonne
    requirement.max_distance_km = body.max_distance_km
    requirement.spec = spec_json(body.spec)


def _posted(db: Session, user: User, requirement_id: int) -> Requirement:
    """Reload after a save; if the requirement is open, alert nearby suppliers whose listings match it well (P14)."""
    requirement = get_own(db, user, requirement_id)
    matching.alert_suppliers(db, requirement)
    return requirement


def create(db: Session, user: User, body: RequirementCreateIn) -> Requirement:
    requirement = Requirement(status=RequirementStatus.open)
    if body.extraction_id is not None:
        requirement.extraction_id = reviewed_extraction(db, user, body.extraction_id).id
    _apply(db, user, requirement, body)
    db.add(requirement)
    db.commit()
    return _posted(db, user, requirement.id)


def update(db: Session, user: User, requirement_id: int, body: RequirementUpdateIn) -> Requirement:
    requirement = get_own(db, user, requirement_id)
    _apply(db, user, requirement, body)
    requirement.status = body.status
    db.commit()
    return _posted(db, user, requirement_id)


def set_status(db: Session, user: User, requirement_id: int, status: str) -> Requirement:
    requirement = get_own(db, user, requirement_id)
    requirement.status = RequirementStatus(status)
    db.commit()
    return _posted(db, user, requirement_id)


def delete(db: Session, user: User, requirement_id: int) -> None:
    requirement = get_own(db, user, requirement_id)
    if db.scalar(select(exists().where(Enquiry.requirement_id == requirement.id))):
        raise ServiceError(409, "You have enquiries linked to this requirement, so it can't be deleted. Close it instead.")
    db.delete(requirement)
    db.commit()

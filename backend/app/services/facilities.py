"""The logged-in user's company facilities."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Facility, User
from .errors import ServiceError


def company_id(user: User) -> int:
    if user.company_id is None:
        raise ServiceError(404, "Your account is not linked to a company.")
    return user.company_id


def own_facilities(db: Session, user: User) -> list[Facility]:
    return list(db.scalars(select(Facility).where(Facility.company_id == company_id(user)).order_by(Facility.id)))


def own_facility(db: Session, user: User, facility_id: int) -> Facility:
    facility = db.get(Facility, facility_id)
    if facility is None or facility.company_id != company_id(user):
        raise ServiceError(422, "Choose one of your own facilities.")
    return facility

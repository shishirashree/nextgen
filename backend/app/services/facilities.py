"""The logged-in user's company: its facilities and contact phone."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Company, Facility, User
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


def set_contact_phone(db: Session, user: User, phone: str | None) -> str | None:
    """The company's contact phone (already normalised by the schema). Shared only after a quote is accepted."""
    company = db.get(Company, company_id(user))
    if company is None:
        raise ServiceError(404, "Your account is not linked to a company.")
    company.contact_phone = phone
    db.commit()
    return company.contact_phone

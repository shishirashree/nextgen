"""The logged-in user's match alerts: list them and mark them as seen.

Alerts stay in the table, but only those still worth acting on are shown: the listing is still
active and the requirement still open. Anything else is "not found" to other users.
"""
from decimal import Decimal

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from ..models import Alert, Facility, Listing, ListingStatus, Requirement, RequirementStatus, User, UserRole
from ..schemas.alerts import AlertOut, AlertsOut
from .errors import ServiceError

LIMIT = 30


def _live(user: User):
    """Alerts for this user whose listing is active and whose requirement is open."""
    return (
        select(Alert)
        .join(Listing, Listing.id == Alert.listing_id)
        .join(Requirement, Requirement.id == Alert.requirement_id)
        .where(Alert.user_id == user.id, Listing.status == ListingStatus.active, Requirement.status == RequirementStatus.open)
    )


def _wanted(requirement: Requirement) -> str:
    return requirement.material_name or (requirement.material.name if requirement.material else requirement.category)


def _location(facility_id: int):
    return select(Facility.location).where(Facility.id == facility_id).scalar_subquery()


def _km(listing: Listing, requirement: Requirement, db: Session) -> Decimal | None:
    metres = db.scalar(select(func.ST_Distance(_location(listing.facility_id), _location(requirement.facility_id))))
    return None if metres is None else Decimal(str(metres / 1000)).quantize(Decimal("1"))


def describe(db: Session, user: User, alert: Alert, listing: Listing, requirement: Requirement) -> AlertOut:
    km = _km(listing, requirement, db)
    away = f", {km} km away" if km is not None else ""
    if user.role == UserRole.supplier:
        title = f"New nearby buyer for {listing.title}"
        detail = f"{requirement.facility.company.name} needs {_wanted(requirement)}{away}"
        link = "/supplier?tab=nearby"
    else:
        title = f"New match for {_wanted(requirement)}"
        detail = f"{listing.facility.company.name} lists {listing.material.name}{away}"
        link = f"/buyer/requirements/{requirement.id}/matches"
    return AlertOut(id=alert.id, seen=alert.seen, created_at=alert.created_at, title=title, detail=detail, link=link)


def list_alerts(db: Session, user: User) -> AlertsOut:
    unseen = db.scalar(select(func.count()).select_from(_live(user).where(Alert.seen.is_(False)).subquery())) or 0
    alerts = list(db.scalars(_live(user).order_by(Alert.seen, Alert.created_at.desc(), Alert.id.desc()).limit(LIMIT)))
    listings = {
        l.id: l
        for l in db.scalars(
            select(Listing)
            .where(Listing.id.in_({a.listing_id for a in alerts}))
            .options(selectinload(Listing.material), selectinload(Listing.facility).selectinload(Facility.company))
        )
    }
    requirements = {
        r.id: r
        for r in db.scalars(
            select(Requirement)
            .where(Requirement.id.in_({a.requirement_id for a in alerts}))
            .options(selectinload(Requirement.material), selectinload(Requirement.facility).selectinload(Facility.company))
        )
    }
    return AlertsOut(
        unseen=unseen,
        alerts=[describe(db, user, a, listings[a.listing_id], requirements[a.requirement_id]) for a in alerts],
    )


def mark_seen(db: Session, user: User, alert_id: int) -> None:
    alert = db.get(Alert, alert_id)
    if alert is None or alert.user_id != user.id:
        raise ServiceError(404, "Alert not found.")
    alert.seen = True
    db.commit()


def mark_all_seen(db: Session, user: User) -> int:
    result = db.execute(update(Alert).where(Alert.user_id == user.id, Alert.seen.is_(False)).values(seen=True))
    db.commit()
    return result.rowcount or 0

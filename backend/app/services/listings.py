"""Supplier listings: create, read, update, change status, delete, attach a document.

A supplier only ever sees and changes listings at their own company's facilities;
anything else is reported as "not found" so other companies' listing ids are not revealed.
"""
from pathlib import Path
from typing import Any

from sqlalchemy import Select, exists, func, select
from sqlalchemy.orm import Session, selectinload

from ..models import Enquiry, Extraction, Facility, Listing, ListingStatus, Material, User
from ..schemas.extraction import Component
from ..schemas.listings import ListingContent, ListingCreateIn, ListingUpdateIn
from . import uploads
from .errors import ServiceError

DOCUMENT_SUFFIXES = {".pdf", ".docx", ".png", ".jpg", ".jpeg"}


def _company_id(user: User) -> int:
    if user.company_id is None:
        raise ServiceError(404, "Your account is not linked to a company.")
    return user.company_id


def own_facilities(db: Session, user: User) -> list[Facility]:
    return list(db.scalars(select(Facility).where(Facility.company_id == _company_id(user)).order_by(Facility.id)))


def _own_facility(db: Session, user: User, facility_id: int) -> Facility:
    facility = db.get(Facility, facility_id)
    if facility is None or facility.company_id != _company_id(user):
        raise ServiceError(422, "Choose one of your own facilities.")
    return facility


def _listing_query(user: User) -> Select[tuple[Listing]]:
    return (
        select(Listing)
        .join(Facility)
        .where(Facility.company_id == _company_id(user))
        .options(selectinload(Listing.material), selectinload(Listing.facility), selectinload(Listing.data_source))
    )


def list_own(db: Session, user: User) -> list[Listing]:
    return list(db.scalars(_listing_query(user).order_by(Listing.created_at.desc(), Listing.id.desc())))


def get_own(db: Session, user: User, listing_id: int) -> Listing:
    listing = db.scalar(_listing_query(user).where(Listing.id == listing_id))
    if listing is None:
        raise ServiceError(404, "Listing not found.")
    return listing


def get_or_create_material(db: Session, name: str, category: str, is_hazardous: bool) -> Material:
    """Materials are shared and matched by name, ignoring case. Existing catalogue entries are not changed."""
    material = db.scalar(select(Material).where(func.lower(Material.name) == name.lower()))
    if material is None:
        material = Material(name=name, category=category, is_hazardous=is_hazardous, aliases=[])
        db.add(material)
        db.flush()
    return material


def composition_json(components: list[Component], notes: str | None) -> dict[str, Any] | None:
    """Stored shape: {"components": [...], "notes": "..."}; null when nothing is provided."""
    data: dict[str, Any] = {}
    if components:
        data["components"] = [c.model_dump(mode="json") for c in components]
    if notes:
        data["notes"] = notes
    return data or None


def read_composition(stored: dict[str, Any] | None) -> tuple[list[Component], str | None]:
    if not stored:
        return [], None
    return [Component.model_validate(c) for c in stored.get("components", [])], stored.get("notes")


def _apply(db: Session, user: User, listing: Listing, body: ListingContent) -> None:
    _own_facility(db, user, body.facility_id)
    material = get_or_create_material(db, body.material_name, body.category, body.is_hazardous)
    listing.facility_id = body.facility_id
    listing.material_id = material.id
    listing.title = body.title or body.material_name
    listing.quantity_tonnes_per_month = body.quantity_tonnes_per_month
    listing.price_per_tonne = body.price_per_tonne
    listing.composition = composition_json(body.composition, body.composition_notes)
    listing.properties = body.properties or None
    listing.is_hazardous = body.is_hazardous


def create(db: Session, user: User, body: ListingCreateIn) -> Listing:
    listing = Listing(status=ListingStatus(body.status))
    if body.extraction_id is not None:
        extraction = db.scalar(
            select(Extraction).where(Extraction.id == body.extraction_id, Extraction.uploaded_by == user.id)
        )
        if extraction is None:
            raise ServiceError(404, "Document extraction not found.")
        if not extraction.reviewed:
            raise ServiceError(409, "Review and confirm the extracted values before creating a listing.")
        listing.extraction_id = extraction.id
        listing.document_path = extraction.document_path
    _apply(db, user, listing, body)
    db.add(listing)
    db.commit()
    return get_own(db, user, listing.id)


def update(db: Session, user: User, listing_id: int, body: ListingUpdateIn) -> Listing:
    listing = get_own(db, user, listing_id)
    _apply(db, user, listing, body)
    listing.status = ListingStatus(body.status)
    db.commit()
    return get_own(db, user, listing_id)


def set_status(db: Session, user: User, listing_id: int, status: str) -> Listing:
    listing = get_own(db, user, listing_id)
    listing.status = ListingStatus(status)
    db.commit()
    return listing


def _release_document(db: Session, listing: Listing) -> None:
    """Delete the listing's file unless an extraction or another listing still uses it."""
    path = listing.document_path
    if not path:
        return
    in_use = db.scalar(
        select(
            exists().where(Extraction.document_path == path)
            | exists().where(Listing.document_path == path, Listing.id != listing.id)
        )
    )
    if not in_use:
        uploads.remove(path)


def delete(db: Session, user: User, listing_id: int) -> None:
    listing = get_own(db, user, listing_id)
    if db.scalar(select(exists().where(Enquiry.listing_id == listing.id))):
        raise ServiceError(409, "Buyers have enquired about this listing, so it can't be deleted. Close it instead.")
    _release_document(db, listing)
    db.delete(listing)
    db.commit()


def attach_document(db: Session, user: User, listing_id: int, filename: str, data: bytes) -> Listing:
    listing = get_own(db, user, listing_id)
    if Path(filename).suffix.lower() not in DOCUMENT_SUFFIXES:
        raise ServiceError(415, "Attach a PDF, Word (.docx), PNG or JPG file.")
    uploads.check_size(data)
    new_path = uploads.save_upload(filename, data)
    _release_document(db, listing)
    listing.document_path = new_path
    db.commit()
    return listing


def document_file(db: Session, user: User, listing_id: int) -> Path:
    listing = get_own(db, user, listing_id)
    if not listing.document_path:
        raise ServiceError(404, "This listing has no document.")
    return uploads.resolve(listing.document_path)

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import get_current_user, require_role
from ..models import Listing, User
from ..schemas.catalogue import DataSourceRead
from ..schemas.listings import ListingCreateIn, ListingStatusIn, ListingUpdateIn, SupplierListingRead
from ..schemas.reuse import ReuseIdeasOut
from ..schemas.small_producers import SimpleListingIn
from ..services import listings as svc
from ..services import reuse, small_producers
from ..services.composition import read_composition
from ..services.errors import ServiceError
from ..services.matching import no_lab_report

router = APIRouter(tags=["listings"])
supplier = require_role("supplier")


def _read(listing: Listing) -> SupplierListingRead:
    components, notes = read_composition(listing.composition)
    return SupplierListingRead(
        id=listing.id,
        facility_id=listing.facility_id,
        facility_name=listing.facility.name,
        title=listing.title,
        material_name=listing.material.name,
        material_category=listing.material.category,
        quantity_tonnes_per_month=listing.quantity_tonnes_per_month,
        price_per_tonne=listing.price_per_tonne,
        composition=components,
        composition_notes=notes,
        properties=listing.properties or {},
        is_hazardous=listing.is_hazardous,
        allow_cluster_pooling=listing.allow_cluster_pooling,
        available_months=listing.available_months,
        status=listing.status,
        has_document=listing.document_path is not None,
        has_photo=listing.photo_path is not None,
        no_lab_report=no_lab_report(listing),
        extraction_id=listing.extraction_id,
        source=DataSourceRead.model_validate(listing.data_source) if listing.data_source else None,
        created_at=listing.created_at,
    )


@router.get("/listings", response_model=list[SupplierListingRead])
def list_listings(user: User = Depends(supplier), db: Session = Depends(get_db)) -> list[SupplierListingRead]:
    try:
        return [_read(listing) for listing in svc.list_own(db, user)]
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/listings", response_model=SupplierListingRead, status_code=201)
def create_listing(body: ListingCreateIn, user: User = Depends(supplier), db: Session = Depends(get_db)) -> SupplierListingRead:
    try:
        return _read(svc.create(db, user, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/listings/{listing_id}", response_model=SupplierListingRead)
def get_listing(listing_id: int, user: User = Depends(supplier), db: Session = Depends(get_db)) -> SupplierListingRead:
    try:
        return _read(svc.get_own(db, user, listing_id))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.put("/listings/{listing_id}", response_model=SupplierListingRead)
def update_listing(
    listing_id: int, body: ListingUpdateIn, user: User = Depends(supplier), db: Session = Depends(get_db)
) -> SupplierListingRead:
    try:
        return _read(svc.update(db, user, listing_id, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.patch("/listings/{listing_id}/status", response_model=SupplierListingRead)
def set_listing_status(
    listing_id: int, body: ListingStatusIn, user: User = Depends(supplier), db: Session = Depends(get_db)
) -> SupplierListingRead:
    try:
        return _read(svc.set_status(db, user, listing_id, body.status))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.delete("/listings/{listing_id}", status_code=204)
def delete_listing(listing_id: int, user: User = Depends(supplier), db: Session = Depends(get_db)) -> Response:
    try:
        svc.delete(db, user, listing_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return Response(status_code=204)


@router.post("/listings/{listing_id}/document", response_model=SupplierListingRead)
def upload_document(
    listing_id: int, file: UploadFile = File(...), user: User = Depends(supplier), db: Session = Depends(get_db)
) -> SupplierListingRead:
    """Attach (or replace) the listing's SDS / test report file."""
    data = file.file.read(get_settings().max_upload_mb * 1024 * 1024 + 1)
    try:
        return _read(svc.attach_document(db, user, listing_id, file.filename or "document", data))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/listings/{listing_id}/document", response_class=FileResponse)
def download_document(listing_id: int, user: User = Depends(supplier), db: Session = Depends(get_db)) -> FileResponse:
    try:
        path = svc.document_file(db, user, listing_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return FileResponse(path, filename=f"listing-{listing_id}-document{path.suffix}", content_disposition_type="inline")


@router.post("/listings/simple", response_model=SupplierListingRead, status_code=201)
def create_simple_listing(body: SimpleListingIn, user: User = Depends(supplier), db: Session = Depends(get_db)) -> SupplierListingRead:
    """Small producers: material from a short list, tonnes/month, months available and a pickup point. No SDS needed."""
    try:
        return _read(small_producers.create_simple_listing(db, user, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/listings/{listing_id}/photo", response_model=SupplierListingRead)
def upload_photo(
    listing_id: int, file: UploadFile = File(...), user: User = Depends(supplier), db: Session = Depends(get_db)
) -> SupplierListingRead:
    data = file.file.read(get_settings().max_upload_mb * 1024 * 1024 + 1)
    try:
        return _read(svc.attach_photo(db, user, listing_id, file.filename or "photo", data))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/listings/{listing_id}/photo", response_class=FileResponse)
def listing_photo(listing_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> FileResponse:
    try:
        path = svc.photo_file(db, user, listing_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return FileResponse(path, content_disposition_type="inline")


@router.get("/listings/{listing_id}/reuse-ideas", response_model=ReuseIdeasOut)
def reuse_ideas(listing_id: int, user: User = Depends(supplier), db: Session = Depends(get_db)) -> ReuseIdeasOut:
    """Reference-backed reuse ideas for the listing's material category and real companies within 150 km in each
    receiving industry. Ideas only: each needs a technical trial."""
    try:
        return reuse.reuse_ideas(db, user, listing_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

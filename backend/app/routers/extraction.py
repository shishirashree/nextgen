from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import require_role
from ..models import Extraction, User
from ..schemas.extraction import ExtractionFields, ExtractionRead
from ..services import extraction as svc
from ..services.errors import ServiceError

router = APIRouter(tags=["extraction"])
member = require_role("supplier", "buyer")


def _read(e: Extraction, notes: list[str] | None = None) -> ExtractionRead:
    return ExtractionRead(
        id=e.id,
        original_filename=e.original_filename,
        doc_type=e.doc_type,
        fields=ExtractionFields.model_validate(e.fields),
        source_snippets=e.source_snippets,
        reviewed=e.reviewed,
        created_at=e.created_at,
        notes=notes or [],
    )


@router.post("/extract", response_model=ExtractionRead, status_code=201)
def extract(file: UploadFile = File(...), user: User = Depends(member), db: Session = Depends(get_db)) -> ExtractionRead:
    """Upload a PDF/DOCX; returns AI-suggested fields with source snippets (reviewed=false)."""
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    try:
        outcome = svc.extract_document(db, user, file.filename or "upload", data)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    db.refresh(outcome.extraction)
    return _read(outcome.extraction, outcome.notes)


@router.get("/extractions/{extraction_id}", response_model=ExtractionRead)
def get_extraction(extraction_id: int, user: User = Depends(member), db: Session = Depends(get_db)) -> ExtractionRead:
    try:
        return _read(svc.get_own_extraction(db, user, extraction_id))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.put("/extractions/{extraction_id}", response_model=ExtractionRead)
def confirm(
    extraction_id: int, body: ExtractionFields, user: User = Depends(member), db: Session = Depends(get_db)
) -> ExtractionRead:
    """Save the reviewed values and mark the extraction reviewed."""
    try:
        return _read(svc.confirm_extraction(db, user, extraction_id, body))
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

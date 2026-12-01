from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import User
from ..schemas.matching import EnquiryOut, MatchesOut, QuoteRequestIn, SortBy
from ..services import deals, matching
from ..services.errors import ServiceError

router = APIRouter(tags=["matching"])
buyer = require_role("buyer")


@router.get("/requirements/{requirement_id}/matches", response_model=MatchesOut)
def requirement_matches(
    requirement_id: int, sort: SortBy = "score", user: User = Depends(buyer), db: Session = Depends(get_db)
) -> MatchesOut:
    """Top 20 matches, ranked by score (default) or by delivered cost per tonne."""
    try:
        return matching.find_matches(db, user, requirement_id, sort)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/enquiries", response_model=EnquiryOut, status_code=201)
def request_quote(body: QuoteRequestIn, user: User = Depends(buyer), db: Session = Depends(get_db)) -> EnquiryOut:
    try:
        enquiry = deals.request_quote(db, user, body.listing_id, body.requirement_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return EnquiryOut.model_validate(enquiry, from_attributes=True)

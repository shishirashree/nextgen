from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import User
from ..schemas.advisor import AdviceOut
from ..schemas.matching import CombinedOut, EnquiryOut, GroupQuoteIn, GroupQuoteOut, MatchesOut, NearbyBuyersOut, QuoteRequestIn, SortBy
from ..services import advisor, cost, deals, matching
from ..services.errors import ServiceError

router = APIRouter(tags=["matching"])
buyer = require_role("buyer")
supplier = require_role("supplier")
MAX_RUPEES = Decimal("10000000")


@router.get("/requirements/{requirement_id}/matches", response_model=MatchesOut)
def requirement_matches(
    requirement_id: int,
    sort: SortBy = "score",
    current_price: Decimal | None = Query(default=None, ge=0, le=MAX_RUPEES, description="What you pay per tonne today (optional)"),
    user: User = Depends(buyer),
    db: Session = Depends(get_db),
) -> MatchesOut:
    """Top 20 matches, ranked by score (default) or by delivered cost per tonne. With `current_price`, each match
    also shows the raw material saved per month."""
    try:
        return matching.find_matches(db, user, requirement_id, sort, current_price)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/requirements/{requirement_id}/advice", response_model=AdviceOut)
def requirement_advice(requirement_id: int, user: User = Depends(buyer), db: Session = Depends(get_db)) -> AdviceOut:
    """AI suggestion over the top 5 matches. `advice` is null when the AI is unavailable; matches work without it."""
    try:
        return advisor.advise(db, user, requirement_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/requirements/{requirement_id}/combined", response_model=CombinedOut)
def combined_option(
    requirement_id: int,
    truck_capacity: Decimal = Query(default=cost.DEFAULT_TRUCK_CAPACITY, gt=0, le=100, description="Truck capacity in tonnes for the shared-truck estimate"),
    user: User = Depends(buyer),
    db: Session = Depends(get_db),
) -> CombinedOut:
    """When no single supplier covers your tonnes/month: up to 3 that together do. Each delivers separately, and a
    shared-truck estimate (pickup order from OSRM /trip) is added when road routing is available."""
    try:
        return matching.combine_suppliers(db, user, requirement_id, truck_capacity)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/supplier/nearby-buyers", response_model=NearbyBuyersOut)
def nearby_buyers(
    disposal_cost: Decimal | None = Query(default=None, ge=0, le=MAX_RUPEES, description="What you pay per tonne to dispose of it today (optional)"),
    user: User = Depends(supplier),
    db: Session = Depends(get_db),
) -> NearbyBuyersOut:
    """Open requirements within 150 km that your active listings match, best first, with reasons."""
    try:
        return matching.find_buyers(db, user, disposal_cost)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.post("/enquiries", response_model=EnquiryOut, status_code=201)
def request_quote(body: QuoteRequestIn, user: User = Depends(buyer), db: Session = Depends(get_db)) -> EnquiryOut:
    try:
        enquiry = deals.request_quote(db, user, body.listing_id, body.requirement_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return EnquiryOut.model_validate(enquiry, from_attributes=True)


@router.post("/enquiries/group", response_model=GroupQuoteOut, status_code=201)
def request_group_quotes(body: GroupQuoteIn, user: User = Depends(buyer), db: Session = Depends(get_db)) -> GroupQuoteOut:
    """"Request quotes from all" for a combined option: one enquiry per supplier, sharing a group id."""
    try:
        group_id, enquiries = deals.request_group_quotes(db, user, body.requirement_id, body.listing_ids)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return GroupQuoteOut(group_id=group_id, enquiries=[EnquiryOut.model_validate(e, from_attributes=True) for e in enquiries])

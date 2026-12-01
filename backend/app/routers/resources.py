from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import User
from ..schemas.resources import FlowsOut, LocalResourcesOut
from ..services import resources
from ..services.errors import ServiceError

router = APIRouter(tags=["resources"])
buyer = require_role("buyer")
member = require_role("supplier", "buyer")


@router.get("/facilities/{facility_id}/local-resources", response_model=LocalResourcesOut)
def local_resources(facility_id: int, user: User = Depends(buyer), db: Session = Depends(get_db)) -> LocalResourcesOut:
    """By-products within 50 km of one of your facilities, grouped by category, with total tonnes/month and the
    average delivered cost per tonne."""
    try:
        return resources.local_resources(db, user, facility_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)


@router.get("/symbiosis-map", response_model=FlowsOut)
def symbiosis_map(user: User = Depends(member), db: Session = Depends(get_db)) -> FlowsOut:
    """Your company's enquiries and deals as supplier → buyer flows, with tonnes in discussion, agreed and delivered."""
    try:
        return resources.my_flows(db, user)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)

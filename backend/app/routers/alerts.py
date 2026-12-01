from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_role
from ..models import User
from ..schemas.alerts import AlertsOut, SeenOut
from ..services import alerts
from ..services.errors import ServiceError

router = APIRouter(prefix="/alerts", tags=["alerts"])
member = require_role("supplier", "buyer")


@router.get("", response_model=AlertsOut)
def my_alerts(user: User = Depends(member), db: Session = Depends(get_db)) -> AlertsOut:
    """Your latest match alerts (unseen first) and how many are unseen."""
    return alerts.list_alerts(db, user)


@router.post("/seen", response_model=SeenOut)
def mark_all_seen(user: User = Depends(member), db: Session = Depends(get_db)) -> SeenOut:
    return SeenOut(marked=alerts.mark_all_seen(db, user))


@router.post("/{alert_id}/seen", status_code=204)
def mark_seen(alert_id: int, user: User = Depends(member), db: Session = Depends(get_db)) -> Response:
    try:
        alerts.mark_seen(db, user, alert_id)
    except ServiceError as e:
        raise HTTPException(e.status_code, e.detail)
    return Response(status_code=204)

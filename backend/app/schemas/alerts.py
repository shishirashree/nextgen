"""Match alerts (P8 creates them, P14 shows them): a buyer hears about a new listing, a supplier about a new need."""
from datetime import datetime

from pydantic import BaseModel


class AlertOut(BaseModel):
    id: int
    seen: bool
    created_at: datetime
    title: str  # e.g. "New match for Fly ash"
    detail: str  # e.g. "Acme Ltd lists Fly ash, 42 km away"
    link: str  # frontend path that shows the match


class AlertsOut(BaseModel):
    unseen: int
    alerts: list[AlertOut]


class SeenOut(BaseModel):
    marked: int

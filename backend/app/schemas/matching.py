"""Match results (P8–P9): rules-based score with reasons, road distance and delivered cost."""
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from ..models.enums import EnquiryStatus, ListingStatus
from .catalogue import DataSourceRead
from .common import GeoPoint

ReasonKind = Literal["good", "verify", "warning"]
SortBy = Literal["score", "delivered_cost"]


class Reason(BaseModel):
    kind: ReasonKind
    text: str


class ScoreBreakdown(BaseModel):
    """Points per rule. Maximums: material 35, quantity 20, spec 25, distance 10, trust 10."""

    material: int
    quantity: int
    spec: int
    distance: int
    trust: int


class SpecFit(BaseModel):
    met: int
    unknown: int
    total: int


class Route(BaseModel):
    road_km: Decimal
    duration_hours: Decimal | None  # null when routing was unavailable: no travel time is guessed
    estimated: bool  # true = straight line × 1.3 because the routing service failed


class Cost(BaseModel):
    """₹ per tonne. Freight uses the configured rate (an assumption)."""

    price_per_tonne: Decimal | None  # null = "Price on request"
    freight_per_tonne: Decimal
    delivered_per_tonne: Decimal | None
    monthly_cost: Decimal | None  # delivered ₹/t × the buyer's tonnes/month


class Match(BaseModel):
    listing_id: int
    title: str
    material_name: str
    material_category: str
    listing_status: ListingStatus
    company_id: int
    company_name: str
    company_claimed: bool
    city: str | None
    location: GeoPoint
    is_hazardous: bool
    quantity_tonnes_per_month: Decimal | None
    trust_score: float | None
    score: int
    breakdown: ScoreBreakdown
    spec_fit: SpecFit
    reasons: list[Reason]
    straight_line_km: Decimal
    route: Route
    cost: Cost
    source: DataSourceRead | None
    quote_requested: bool
    enquiry_id: int | None  # the deal room, once a quote is requested


class Excluded(BaseModel):
    listing_id: int
    company_name: str
    material_name: str
    reason: str


class MatchesOut(BaseModel):
    requirement_id: int
    buyer_location: GeoPoint
    sort: SortBy
    freight_rate_per_tonne_km: Decimal  # "Assumption" in the UI
    matches: list[Match]
    excluded_count: int
    excluded: list[Excluded]


class QuoteRequestIn(BaseModel):
    listing_id: int
    requirement_id: int


class EnquiryOut(BaseModel):
    id: int
    listing_id: int
    requirement_id: int | None
    status: EnquiryStatus
    created_at: datetime

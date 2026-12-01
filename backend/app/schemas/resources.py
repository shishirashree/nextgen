"""Buyer views of what is around them (P18): local by-products and the symbiosis map of their own flows."""
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from ..models.enums import EnquiryStatus
from .common import GeoPoint


class ResourceGroup(BaseModel):
    category: str
    materials: list[str]
    listings: int
    unclaimed_public: int  # of which imported public data (not active listings)
    total_tonnes_per_month: Decimal  # sum of the quantities that were given
    quantity_not_provided: int
    avg_delivered_per_tonne: Decimal | None  # mean over the priced listings; null when none has a price
    priced_listings: int
    nearest_road_km: Decimal
    road_km_estimated: bool  # true if any distance in this group is straight line × 1.3


class LocalResourcesOut(BaseModel):
    facility_id: int
    facility_name: str
    radius_km: int
    freight_rate_per_tonne_km: Decimal  # "Assumption" in the UI
    groups: list[ResourceGroup]
    listings_considered: int
    capped: bool  # true when only the nearest listings were included


Stage = Literal["discussion", "agreed", "delivered"]
TonnesBasis = Literal["deal", "quote"]


class Flow(BaseModel):
    enquiry_id: int
    status: EnquiryStatus
    stage: Stage
    material_name: str
    supplier_name: str
    buyer_name: str
    supplier_location: GeoPoint
    buyer_location: GeoPoint
    tonnes: Decimal | None  # from the deal summary, else the latest quote; null if neither exists yet
    tonnes_basis: TonnesBasis | None


class FlowTotals(BaseModel):
    discussion: Decimal
    agreed: Decimal
    delivered: Decimal
    without_quantity: int  # flows with no quote or deal yet, not counted in the totals


class FlowsOut(BaseModel):
    flows: list[Flow]
    totals: FlowTotals
    hidden_without_location: int

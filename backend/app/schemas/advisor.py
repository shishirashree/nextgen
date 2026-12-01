"""AI Match Advisor (P16): a suggestion over the top matches, checked against the numbers it was given."""
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

# --- What the LLM sees: only the computed match numbers and reasons (no company names) ---


class AdvisorOption(BaseModel):
    option: int  # 1 = best match score; same order as "Best match" on the Matches page
    listing_id: int
    score: int
    reasons: list[str]
    material_price_per_tonne: Decimal | None  # null = price on request
    freight_per_tonne: Decimal
    delivered_per_tonne: Decimal | None
    road_km: Decimal
    road_km_estimated: bool
    quantity_tonnes_per_month: Decimal | None  # null = not provided
    missing_spec_fields: list[str]
    is_hazardous: bool
    trust_score: float | None  # null = no ratings yet


class AdvisorInput(BaseModel):
    need_tonnes_per_month: Decimal
    max_price_per_tonne: Decimal | None
    freight_rate_per_tonne_km: Decimal
    options: list[AdvisorOption]


# --- What the LLM must reply ------------------------------------------------------


class LLMOptionAdvice(BaseModel):
    listing_id: int
    pros: list[str] = Field(default_factory=list)
    cons: list[str] = Field(default_factory=list)
    next_step: str | None = None


class LLMAdvice(BaseModel):
    best_pick_listing_id: int | None = None
    summary: str | None = None
    per_option: list[LLMOptionAdvice] = Field(default_factory=list)
    questions_to_ask_supplier: list[str] = Field(default_factory=list)


# --- What the API returns -----------------------------------------------------------


class OptionAdvice(BaseModel):
    option: int
    listing_id: int
    company_name: str
    pros: list[str]
    cons: list[str]
    next_step: str | None


class Advice(BaseModel):
    best_pick_listing_id: int | None
    summary: str | None
    per_option: list[OptionAdvice]
    questions_to_ask_supplier: list[str]
    dropped: int  # parts removed because they used a number or listing not in the input
    generated_at: datetime


class AdviceOut(BaseModel):
    requirement_id: int
    advice: Advice | None  # null = hide the Advisor box; matches work without it
    unavailable_reason: str | None

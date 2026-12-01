"""Reuse ideas for a supplier's listing (P18): reference-backed pathways and nearby companies in the receiving industry."""
from decimal import Decimal

from pydantic import BaseModel

REUSE_LABEL = "Reuse idea from reference source — needs technical trial."


class NearbyCompany(BaseModel):
    """A real company (signed up, or an imported public profile) whose industry is the pathway's receiving industry."""

    company_id: int
    name: str
    city: str | None
    claimed: bool  # false = public profile, not yet on SymbioMatch
    straight_line_km: Decimal


class ReuseIdea(BaseModel):
    pathway_id: int
    use_case: str
    receiving_industry: str
    reference_url: str
    notes: str | None
    explanation: str | None  # 2 lines from the LLM, written only from this row; null when the AI is unavailable
    companies: list[NearbyCompany]


class ReuseIdeasOut(BaseModel):
    listing_id: int
    material_category: str
    radius_km: int
    label: str = REUSE_LABEL
    ideas: list[ReuseIdea]
    explanation_unavailable: str | None  # why there are no AI explanations, if so


class LLMExplanation(BaseModel):
    pathway_id: int
    text: str


class LLMExplanations(BaseModel):
    explanations: list[LLMExplanation] = []

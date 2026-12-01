"""Buyer requirements (P7): what material is needed, how much, and the required spec ranges."""
import re
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from ..models.enums import RequirementStatus
from .common import ORMModel

DEFAULT_MAX_DISTANCE_KM = Decimal(150)
SPEC_KEY = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,59}$")


class SpecRange(BaseModel):
    """A required range for one property or component, e.g. moisture_pct ≤ 10 or SiO2_pct ≥ 35."""

    min: float | None = None
    max: float | None = None

    @model_validator(mode="after")
    def check(self) -> "SpecRange":
        if self.min is None and self.max is None:
            raise ValueError("give a minimum, a maximum or both")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("minimum cannot be greater than maximum")
        return self


class RequirementContent(BaseModel):
    facility_id: int
    material_name: str | None = Field(default=None, max_length=160)
    category: str = Field(min_length=2, max_length=120)
    quantity_tonnes_per_month: Decimal = Field(gt=0, max_digits=14, decimal_places=3)
    max_price_per_tonne: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    max_distance_km: Decimal = Field(default=DEFAULT_MAX_DISTANCE_KM, gt=0, le=5000, max_digits=8, decimal_places=2)
    # {"moisture_pct": {"max": 10}, "SiO2_pct": {"min": 35}}
    spec: dict[str, SpecRange] = {}

    @field_validator("material_name", "category", mode="before")
    @classmethod
    def strip(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip() or None
        return v

    @field_validator("spec")
    @classmethod
    def spec_keys(cls, v: dict[str, SpecRange]) -> dict[str, SpecRange]:
        for key in v:
            if not SPEC_KEY.match(key):
                raise ValueError(f"'{key}' is not a valid name; use letters, digits and _ only, e.g. SiO2_pct")
        return v


class RequirementCreateIn(RequirementContent):
    # A reviewed requirement-spec extraction from POST /extract.
    extraction_id: int | None = None


class RequirementUpdateIn(RequirementContent):
    status: RequirementStatus


class RequirementStatusIn(BaseModel):
    status: Literal["open", "closed"]


class BuyerRequirementRead(ORMModel):
    id: int
    facility_id: int
    facility_name: str
    material_id: int | None
    material_name: str | None
    category: str
    quantity_tonnes_per_month: Decimal
    max_price_per_tonne: Decimal | None
    max_distance_km: Decimal
    spec: dict[str, SpecRange]
    status: RequirementStatus
    extraction_id: int | None
    created_at: datetime

"""Simple listing form for small producers and farmer groups (P18): no SDS needed."""
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from .common import GeoPoint

SimpleMaterial = Literal["rice_husk", "coconut_husk", "coffee_husk", "bagasse", "areca_husk", "other"]


class SimpleListingIn(BaseModel):
    material: SimpleMaterial
    other_name: str | None = Field(default=None, max_length=160)  # required when material = "other"
    tonnes_per_month: Decimal = Field(gt=0, le=100000, max_digits=14, decimal_places=3)
    available_months: list[int] = Field(min_length=1, max_length=12)
    pickup: GeoPoint

    @field_validator("other_name", mode="before")
    @classmethod
    def strip(cls, v: object) -> object:
        return (v.strip() or None) if isinstance(v, str) else v

    @field_validator("available_months")
    @classmethod
    def months(cls, v: list[int]) -> list[int]:
        if any(m < 1 or m > 12 for m in v):
            raise ValueError("months must be 1 to 12")
        return sorted(set(v))

    @model_validator(mode="after")
    def other_needs_name(self) -> "SimpleListingIn":
        if self.material == "other" and (self.other_name is None or len(self.other_name) < 2):
            raise ValueError("Type the name of the material.")
        return self

"""Shapes for AI document extraction (code.md §4.8): every value carries the exact source text."""
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, model_validator

from .common import ORMModel

STANDARD_PROPERTIES = ("moisture_pct", "ph", "particle_size", "density", "calorific_value")


class DocType(str, Enum):
    SDS = "SDS"
    TEST_REPORT = "TEST_REPORT"
    SPEC_SHEET = "SPEC_SHEET"
    REQUIREMENT_SPEC = "REQUIREMENT_SPEC"
    OTHER = "OTHER"


Scalar = str | float | bool


class Sourced[T](BaseModel):
    """An extracted value and the verbatim document text it came from. Both null when not stated."""

    value: T | None = None
    source_snippet: str | None = None


class SourcedComponent(BaseModel):
    component: str = Field(min_length=1)
    cas_no: str | None = None
    percent_min: float | None = Field(default=None, ge=0, le=100)
    percent_max: float | None = Field(default=None, ge=0, le=100)
    source_snippet: str | None = None


class LLMExtraction(BaseModel):
    """What the LLM must return. Every key is required (its value may be null)."""

    doc_type: Sourced[DocType]
    material_name: Sourced[str]
    category: Sourced[str]
    physical_form: Sourced[str]
    composition: list[SourcedComponent]
    properties: dict[str, Sourced[Scalar]]
    hazard_classification: Sourced[str]
    is_hazardous: Sourced[bool]
    quantity: Sourced[float]
    unit: Sourced[str]
    location_text: Sourced[str]


class Component(BaseModel):
    component: str = Field(min_length=1, max_length=255)
    cas_no: str | None = Field(default=None, max_length=40)
    percent_min: float | None = Field(default=None, ge=0, le=100)
    percent_max: float | None = Field(default=None, ge=0, le=100)

    @model_validator(mode="after")
    def range_order(self) -> "Component":
        if self.percent_min is not None and self.percent_max is not None and self.percent_min > self.percent_max:
            raise ValueError("percent_min cannot be greater than percent_max")
        return self


class ExtractionFields(BaseModel):
    """Values only. This is what the user reviews and edits."""

    doc_type: DocType | None = None
    material_name: str | None = Field(default=None, max_length=160)
    category: str | None = Field(default=None, max_length=120)
    physical_form: str | None = Field(default=None, max_length=120)
    composition: list[Component] = []
    properties: dict[str, Scalar | None] = {}
    hazard_classification: str | None = None
    is_hazardous: bool | None = None
    quantity: float | None = Field(default=None, ge=0)
    unit: str | None = Field(default=None, max_length=40)
    location_text: str | None = None


class ExtractionRead(ORMModel):
    id: int
    original_filename: str
    doc_type: str
    fields: ExtractionFields
    # Keys: "material_name", "composition.0", "properties.ph", ...
    source_snippets: dict[str, str | None]
    reviewed: bool
    created_at: datetime
    notes: list[str] = []

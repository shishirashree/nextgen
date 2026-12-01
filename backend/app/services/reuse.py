"""Reuse ideas for a listing (P18): documented reuse pathways for its material category, from
data/reuse_pathways.csv, plus real companies within 150 km whose industry is the receiving industry.

Ideas only (code.md §4): every row needs a reference URL, and the UI labels each idea
"Reuse idea from reference source — needs technical trial." The LLM writes a 2-line explanation
from the CSV row alone; it never sees the listing or the company, and its text is dropped if it adds
numbers or recipe / verdict words that are not in the row. Without the LLM the row is still shown.
"""
import csv
import hashlib
import logging
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Company, Facility, ReusePathway, User
from ..schemas.reuse import LLMExplanations, NearbyCompany, ReuseIdea, ReuseIdeasOut
from . import listings
from .advisor import numbers_in
from .errors import ServiceError
from .llm import LLMError, call_llm_json

log = logging.getLogger(__name__)

CSV_COLUMNS = ["material_category", "use_case", "receiving_industry", "reference_url", "notes"]
NEARBY_KM = 150
MAX_COMPANIES = 10
EXPLANATION_MAX_LINES = 2
EXPLANATION_MAX_WORDS = 60
CACHE_LIMIT = 2_000

# Words that would turn an idea into a recipe, a dosage or a verdict. Allowed only if the reference row itself uses them.
_RECIPE_OR_VERDICT = re.compile(
    r"\b(recipe|ratio|proportion|dosage|dose|mix design|parts by|kg/m|guarantee\w*|certif\w*|approved|proven|"
    r"safe|safely|compatible|suitable|will work)\b",
    re.IGNORECASE,
)

SYSTEM_PROMPT = """You explain a documented by-product reuse idea to a supplier in plain English.
Rules:
- Use ONLY the facts in the given row. Add no new facts, numbers, percentages, quantities or company names.
- Exactly 2 short lines per row: line 1 = what the reuse is; line 2 = what the supplier should check with the receiving industry.
- Never give a recipe, mix ratio, dosage or process steps. Never say the material is safe, suitable, compatible, approved or will work.
Reply with one JSON object only, no other text:
{"explanations": [{"pathway_id": <id from the input>, "text": "<line 1>\\n<line 2>"}]}"""

_cache: dict[str, str] = {}


# --- Import -------------------------------------------------------------------


class PathwayRow(BaseModel):
    material_category: str = Field(min_length=2, max_length=120)
    use_case: str = Field(min_length=3)
    receiving_industry: str = Field(min_length=2, max_length=160)
    reference_url: str
    notes: str | None = None

    @field_validator("*", mode="before")
    @classmethod
    def blank_to_none(cls, v: Any) -> Any:
        if isinstance(v, str):
            return v.strip() or None
        return v

    @field_validator("reference_url")
    @classmethod
    def http_url(cls, v: str) -> str:
        if not v.lower().startswith(("http://", "https://")):
            raise ValueError("must start with http:// or https://")
        return v


@dataclass
class PathwayImportReport:
    rows: int = 0
    imported: int = 0
    duplicates: int = 0
    skipped: list[tuple[int, str]] = field(default_factory=list)

    def summary(self) -> str:
        lines = [f"Rows read: {self.rows}", f"Pathways imported: {self.imported}", f"Already imported: {self.duplicates}", f"Skipped: {len(self.skipped)}"]
        return "\n".join(lines + [f"  line {line}: {reason}" for line, reason in self.skipped])


def _problem(err: ValidationError) -> str:
    first = err.errors()[0]
    name = ".".join(str(p) for p in first["loc"]) or "row"
    return f"{name} is required" if first.get("input") is None else f"{name} {first['msg']}"


def import_pathways(db: Session, lines: Iterable[str]) -> PathwayImportReport:
    """Rows without a reference_url (or with a non-http one) are skipped and reported. Re-importing is safe."""
    reader = csv.DictReader(lines)
    missing = [c for c in CSV_COLUMNS if c not in (reader.fieldnames or [])]
    if missing:
        raise ServiceError(422, f"CSV is missing column(s): {', '.join(missing)}")
    report = PathwayImportReport()
    for raw in reader:
        if not any((v or "").strip() for v in raw.values() if isinstance(v, str)):
            continue
        report.rows += 1
        line = reader.line_num
        try:
            row = PathwayRow.model_validate({c: raw.get(c) for c in CSV_COLUMNS})
        except ValidationError as e:
            report.skipped.append((line, _problem(e)))
            continue
        exists = db.scalar(
            select(ReusePathway.id).where(
                func.lower(ReusePathway.material_category) == row.material_category.lower(),
                func.lower(ReusePathway.use_case) == row.use_case.lower(),
                func.lower(ReusePathway.receiving_industry) == row.receiving_industry.lower(),
                ReusePathway.reference_url == row.reference_url,
            )
        )
        if exists is not None:
            report.duplicates += 1
            continue
        db.add(ReusePathway(**row.model_dump()))
        db.flush()
        report.imported += 1
    db.commit()
    return report


# --- Ideas --------------------------------------------------------------------


def pathways_for(db: Session, category: str) -> list[ReusePathway]:
    return list(
        db.scalars(
            select(ReusePathway)
            .where(func.lower(func.trim(ReusePathway.material_category)) == category.strip().lower())
            .order_by(ReusePathway.receiving_industry, ReusePathway.id)
        )
    )


def companies_near(db: Session, facility_id: int, industry: str, exclude_company_id: int, km: int = NEARBY_KM) -> list[NearbyCompany]:
    """Companies with a facility within `km` (straight line) whose industry equals `industry`, ignoring case. Nearest first."""
    here = select(Facility.location).where(Facility.id == facility_id).scalar_subquery()
    distance = (func.min(func.ST_Distance(Facility.location, here)) / 1000).label("km")
    rows = db.execute(
        select(Company, distance)
        .join(Facility, Facility.company_id == Company.id)
        .where(
            func.lower(func.trim(Company.industry)) == industry.strip().lower(),
            Company.id != exclude_company_id,
            Facility.location.is_not(None),
            func.ST_DWithin(Facility.location, here, km * 1000),
        )
        .group_by(Company.id)
        .order_by(distance, Company.id)
        .limit(MAX_COMPANIES)
    ).all()
    return [
        NearbyCompany(company_id=c.id, name=c.name, city=c.city, claimed=c.claimed, straight_line_km=Decimal(str(d)).quantize(Decimal("0.1")))
        for c, d in rows
    ]


def _row_text(p: ReusePathway) -> str:
    return " ".join(x for x in (p.material_category, p.use_case, p.receiving_industry, p.notes or "") if x)


def _key(p: ReusePathway) -> str:
    return hashlib.sha256(f"{p.id}|{_row_text(p)}".encode()).hexdigest()


def clean_explanation(text: str, row_text: str) -> str | None:
    """The LLM's 2 lines, or None if they break a rule: more than 2 lines or 60 words, a number not in the row,
    or a recipe / verdict word the row doesn't use."""
    lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    if not lines or len(lines) > EXPLANATION_MAX_LINES:
        return None
    joined = "\n".join(lines)
    if len(joined.split()) > EXPLANATION_MAX_WORDS:
        return None
    if not numbers_in(joined) <= numbers_in(row_text):
        return None
    row_lower = row_text.lower()
    if any(m.group(0).lower() not in row_lower for m in _RECIPE_OR_VERDICT.finditer(joined)):
        return None
    return joined


def explain(pathways: list[ReusePathway]) -> tuple[dict[int, str], str | None]:
    """Explanations by pathway id, from the cache or one LLM call. The second value says why some are missing."""
    out = {p.id: _cache[_key(p)] for p in pathways if _key(p) in _cache}
    todo = [p for p in pathways if p.id not in out]
    if not todo:
        return out, None
    rows = [
        {"pathway_id": p.id, "material_category": p.material_category, "use_case": p.use_case, "receiving_industry": p.receiving_industry, "notes": p.notes}
        for p in todo
    ]
    try:
        reply = call_llm_json(f"Explain each reuse idea row.\n{rows}", LLMExplanations, system=SYSTEM_PROMPT)
    except LLMError as e:
        log.warning("Reuse explanations unavailable: %s", e.detail)
        return out, e.detail
    by_id = {p.id: p for p in todo}
    for item in reply.explanations:
        p = by_id.get(item.pathway_id)
        text = clean_explanation(item.text, _row_text(p)) if p else None
        if p is None or text is None or p.id in out:
            continue
        if len(_cache) > CACHE_LIMIT:
            _cache.clear()
        _cache[_key(p)] = text
        out[p.id] = text
    return out, None if len(out) == len(pathways) else "Some AI explanations did not pass the checks; the reference row is shown instead."


def reuse_ideas(db: Session, user: User, listing_id: int) -> ReuseIdeasOut:
    """Ideas for one of the supplier's own listings."""
    listing = listings.get_own(db, user, listing_id)
    category = listing.material.category
    pathways = pathways_for(db, category)
    texts, unavailable = explain(pathways) if pathways else ({}, None)
    own_company = listing.facility.company_id
    located = listing.facility.location is not None
    return ReuseIdeasOut(
        listing_id=listing.id,
        material_category=category,
        radius_km=NEARBY_KM,
        ideas=[
            ReuseIdea(
                pathway_id=p.id,
                use_case=p.use_case,
                receiving_industry=p.receiving_industry,
                reference_url=p.reference_url,
                notes=p.notes,
                explanation=texts.get(p.id),
                companies=companies_near(db, listing.facility_id, p.receiving_industry, own_company) if located else [],
            )
            for p in pathways
        ],
        explanation_unavailable=unavailable,
    )

"""Material description normalisation.

Two interchangeable engines produce the same output shape:
  * LLM engine (Claude via the official Anthropic SDK) — used when ANTHROPIC_API_KEY is configured.
  * Rule-based engine — deterministic keyword/regex matching, used when no key is set or the LLM call fails.

The output records which engine produced it (`method`). Nothing is ever fabricated: when no LLM is
configured the rule engine runs for real; we never pretend a rule result came from an LLM.
Extracted specification values are only those *explicitly stated* in the text, each with the source quote.
"""
from __future__ import annotations

import logging
import re
from typing import Literal

from pydantic import BaseModel, Field

from .config import get_settings

log = logging.getLogger(__name__)

CATEGORY_SLUGS = (
    "fly_ash",
    "bottom_ash",
    "blast_furnace_slag",
    "steel_slag",
    "bagasse",
    "rice_husk",
    "foundry_sand",
    "scrap_metal",
    "waste_heat",
    "other",
)

CATEGORY_META: dict[str, dict] = {
    "fly_ash": {"name": "Fly ash", "family": "coal-ash", "group": "Mineral by-product"},
    "bottom_ash": {"name": "Bottom ash", "family": "coal-ash", "group": "Mineral by-product"},
    "blast_furnace_slag": {"name": "Blast furnace slag", "family": "slag", "group": "Metallurgical by-product"},
    "steel_slag": {"name": "Steel slag", "family": "slag", "group": "Metallurgical by-product"},
    "bagasse": {"name": "Bagasse", "family": "biomass", "group": "Agro-industrial biomass"},
    "rice_husk": {"name": "Rice husk", "family": "biomass", "group": "Agro-industrial biomass"},
    "foundry_sand": {"name": "Foundry sand", "family": "sand", "group": "Mineral by-product"},
    "scrap_metal": {"name": "Scrap metal", "family": "metal", "group": "Metal residue"},
    "waste_heat": {"name": "Waste heat", "family": "energy", "group": "Energy by-product"},
    "other": {"name": "Other industrial by-products", "family": "other", "group": "Unclassified"},
}

# (pattern, weight). Patterns are matched case-insensitively against name + description.
RULES: dict[str, list[tuple[str, float]]] = {
    "fly_ash": [
        (r"\bfly[\s-]?ash\b", 5),
        (r"\bpulveri[sz]ed fuel ash\b|\bpfa\b", 5),
        (r"\b(coal|lignite)\b.*\b(combustion|boiler|thermal|fired)\b|\b(combustion|boiler|thermal)\b.*\bcoal\b", 2),
        (r"\bfine\b.*\b(powder|ash|residue)\b|\bpowder(ed|y)?\b", 1.5),
        (r"\besp\b|electrostatic precipitator", 2),
        (r"\bpozzolan", 1),
    ],
    "bottom_ash": [
        (r"\bbottom[\s-]?ash\b", 5),
        (r"\bclinker ash\b|\bfurnace bottom\b", 4),
        (r"\b(coal|boiler)\b", 1),
        (r"\bcoarse\b|\bgranular\b", 1),
    ],
    "blast_furnace_slag": [
        (r"\bblast[\s-]?furnace slag\b|\bbf slag\b", 5),
        (r"\bggbf?s\b|ground granulated", 5),
        (r"\bgranulated slag\b|\bpig iron\b|\biron[\s-]?making\b", 3),
    ],
    "steel_slag": [
        (r"\bsteel[\s-]?(making )?slag\b", 5),
        (r"\b(ld|bof|eaf|converter|induction furnace) slag\b", 5),
        (r"\bslag\b", 1),
        (r"\bsteel\b", 1),
    ],
    "bagasse": [
        (r"\bbagasse\b", 5),
        (r"\bsugar\s?cane\b.*\b(fibre|fiber|residue|pulp)\b|\bcane (fibre|fiber|residue)\b", 4),
        (r"\bsugar (mill|factory)\b", 2),
    ],
    "rice_husk": [
        (r"\brice[\s-]?husk\b|\bpaddy husk\b|\brice hull", 5),
        (r"\bpaddy\b|\brice mill", 2),
        (r"\bhusk\b", 2),
    ],
    "foundry_sand": [
        (r"\bfoundry sand\b|\bspent (foundry )?sand\b", 5),
        (r"\b(moulding|molding|core|green) sand\b", 4),
        (r"\bcasting\b|\bfoundry\b", 1.5),
        (r"\bsand\b", 1),
    ],
    "scrap_metal": [
        (r"\bscrap\b", 4),
        (r"\bturnings\b|\bborings\b|\boff[\s-]?cuts\b|\bswarf\b", 4),
        (r"\b(ferrous|non[\s-]?ferrous|ms|mild steel|aluminium|aluminum|copper|cast iron)\b", 1),
    ],
    "waste_heat": [
        (r"\bwaste heat\b|\bsurplus heat\b|\bexcess heat\b", 5),
        (r"\bflue gas\b|\bexhaust (gas|heat)\b|\bsurplus steam\b|\blow[\s-]?pressure steam\b", 4),
        (r"\bhot water\b|\bthermal energy\b", 2),
    ],
}

SOURCE_RULES: list[tuple[str, str]] = [
    (r"\bcoal\b|\bthermal (power|plant)\b|\bboiler\b", "Coal combustion"),
    (r"\bblast furnace\b|\biron[\s-]?making\b|\bpig iron\b", "Iron making"),
    (r"\bsteel\b|\b(ld|bof|eaf)\b|\binduction furnace\b", "Steel making"),
    (r"\bsugar\b|\bcane\b", "Sugar milling"),
    (r"\bpaddy\b|\brice\b", "Rice milling"),
    (r"\bfoundry\b|\bcasting\b", "Metal casting"),
    (r"\bmachining\b|\bfabrication\b|\bturnings\b|\bstamping\b", "Metal fabrication / machining"),
    (r"\bkiln\b|\bcement\b", "Cement manufacturing"),
]

FORM_RULES: list[tuple[str, str]] = [
    (r"\bfine\b.*\bpowder\b|\bpowder(ed|y)?\b", "Fine powder"),
    (r"\bgranul(ar|ated)\b|\bgrains?\b", "Granular"),
    (r"\blumps?\b|\baggregate\b|\bboulders?\b", "Lumps / aggregate"),
    (r"\bfib(re|er|rous)\b", "Fibrous"),
    (r"\bsludge\b|\bslurry\b|\bwet cake\b", "Sludge / slurry"),
    (r"\bsteam\b|\bflue gas\b|\bheat\b", "Thermal energy"),
    (r"\bturnings\b|\bpieces\b|\bsheets?\b|\boff[\s-]?cuts\b", "Solid pieces"),
    (r"\bloose\b|\bbulk\b", "Loose bulk solid"),
]

SPEC_PATTERNS: list[tuple[str, str, str]] = [
    ("moisture_pct", r"moisture[^.%\d]{0,25}?(\d+(?:\.\d+)?)\s*%", "%"),
    ("purity_pct", r"purity[^.%\d]{0,25}?(\d+(?:\.\d+)?)\s*%", "%"),
    ("loi_pct", r"(?:loss on ignition|\bloi\b)[^.%\d]{0,25}?(\d+(?:\.\d+)?)\s*%", "%"),
    ("sio2_pct", r"sio2[^.%\d]{0,15}?(\d+(?:\.\d+)?)\s*%", "%"),
    ("cao_pct", r"cao[^.%\d]{0,15}?(\d+(?:\.\d+)?)\s*%", "%"),
    ("gcv_kcal_kg", r"(?:gcv|calorific value)[^.\d]{0,25}?(\d{3,5})\s*kcal", "kcal/kg"),
]


class ExtractedSpec(BaseModel):
    key: str = Field(description="snake_case spec key, e.g. moisture_pct, purity_pct, sio2_pct, loi_pct")
    value: str = Field(description="Value exactly as stated in the text")
    unit: str | None = None
    quote: str = Field(description="Verbatim phrase from the input that states this value")


class NormalizedMaterial(BaseModel):
    material_name: str = Field(description="Standard industry name of the material, e.g. 'Fly ash'")
    category_slug: Literal[
        "fly_ash", "bottom_ash", "blast_furnace_slag", "steel_slag", "bagasse",
        "rice_husk", "foundry_sand", "scrap_metal", "waste_heat", "other",
    ]
    material_group: str = Field(description="Broad group, e.g. 'Mineral by-product', 'Agro-industrial biomass'")
    source_process: str | None = Field(description="Generating process if stated or clearly implied, else null")
    physical_form: str | None = Field(description="Physical form if stated, e.g. 'Fine powder', else null")
    extracted_specs: list[ExtractedSpec] = Field(
        description="Only numeric/technical values explicitly written in the text. Empty if none."
    )
    confidence: Literal["low", "medium", "high"]
    notes: str = Field(description="One short sentence on ambiguity or what is unclear. Empty if none.")


SYSTEM_PROMPT = """You normalise free-text descriptions of industrial by-products for a B2B \
material-exchange platform. Map each description to the closest standard material and category.

Rules:
- Only report specification values that are explicitly written in the input, with the verbatim quote. \
Never estimate, infer or fill in typical values for moisture, purity, chemistry or anything else.
- If the generating process or physical form is not stated or clearly implied, return null.
- Use category 'other' when nothing fits; lower confidence when the description is vague.
- You are not assessing safety, chemical compatibility or regulatory compliance."""


def _text(name: str | None, description: str | None, hint: str | None) -> str:
    return " . ".join(p for p in (name, description, hint) if p)


def rule_normalize(name: str | None, description: str | None, category_hint: str | None = None) -> dict:
    text = _text(name, description, None).lower()
    scores: dict[str, float] = {}
    matched_terms: dict[str, list[str]] = {}
    for slug, patterns in RULES.items():
        for pat, w in patterns:
            m = re.search(pat, text)
            if m:
                scores[slug] = scores.get(slug, 0) + w
                matched_terms.setdefault(slug, []).append(m.group(0).strip())

    if scores:
        best = max(scores, key=lambda s: scores[s])
        top = scores[best]
        confidence = "high" if top >= 5 else "medium" if top >= 3 else "low"
    elif category_hint in CATEGORY_META and category_hint != "other":
        best, confidence = category_hint, "low"
    else:
        best, confidence = "other", "low"

    source = next((label for pat, label in SOURCE_RULES if re.search(pat, text)), None)
    form = next((label for pat, label in FORM_RULES if re.search(pat, text)), None)

    specs = []
    for key, pat, unit in SPEC_PATTERNS:
        m = re.search(pat, text)
        if m:
            specs.append({"key": key, "value": m.group(1), "unit": unit, "quote": m.group(0).strip()})

    meta = CATEGORY_META[best]
    notes = ""
    if best != "other" and matched_terms.get(best):
        notes = "Matched terms: " + ", ".join(dict.fromkeys(matched_terms[best]))
    elif best == "other":
        notes = "No known material pattern recognised in the description."

    return {
        "material_name": meta["name"] if best != "other" else (name or "Unclassified by-product"),
        "category_slug": best,
        "material_group": meta["group"],
        "source_process": source,
        "physical_form": form,
        "extracted_specs": specs,
        "confidence": confidence,
        "notes": notes,
        "method": "rules",
        "engine": "Rule-based keyword normaliser",
    }


def llm_available() -> bool:
    return bool(get_settings().anthropic_api_key)


def llm_normalize(name: str | None, description: str | None, category_hint: str | None = None) -> dict:
    import anthropic

    s = get_settings()
    client = anthropic.Anthropic(api_key=s.anthropic_api_key, timeout=45.0, max_retries=1)
    user_text = (
        f"Listing name: {name or '(none)'}\n"
        f"Category selected by the user: {category_hint or '(none)'}\n"
        f"Description:\n{description or '(none)'}"
    )
    response = client.beta.messages.parse(
        model=s.llm_model,
        max_tokens=4000,
        system=SYSTEM_PROMPT,
        output_config={"effort": "low"},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=[{"role": "user", "content": user_text}],
        output_format=NormalizedMaterial,
    )
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise RuntimeError(f"LLM returned no usable output (stop_reason={response.stop_reason})")
    out = response.parsed_output.model_dump()
    out["extracted_specs"] = [sp for sp in out["extracted_specs"] if sp.get("quote")]
    out["method"] = "llm"
    out["engine"] = f"LLM ({response.model})"
    return out


def normalize(name: str | None, description: str | None, category_hint: str | None = None) -> dict:
    """Normalise with the LLM when configured; otherwise (or on failure) use the rule engine."""
    if llm_available():
        try:
            return llm_normalize(name, description, category_hint)
        except Exception as exc:  # network/auth/refusal — degrade to rules, and say so
            log.warning("LLM normalisation failed, using rules: %s", exc)
            out = rule_normalize(name, description, category_hint)
            out["engine"] = "Rule-based keyword normaliser (LLM call failed)"
            return out
    return rule_normalize(name, description, category_hint)

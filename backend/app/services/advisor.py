"""AI Match Advisor: an LLM suggestion over the top 5 matches (code.md §4.8: AI output is a suggestion).

The LLM sees only what matching.py and cost.py already computed: scores, reasons and the cost and
distance numbers, with no company names. Its reply is checked before anyone sees it:
- every number in its text must appear in the input, so it can't invent or recalculate figures;
- listing ids must be among the options it was given.
Anything that fails a check is dropped. If the LLM is unavailable, the advice is null and the
Matches page simply hides the box.
"""
import hashlib
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Listing, User
from ..schemas.advisor import Advice, AdviceOut, AdvisorInput, AdvisorOption, LLMAdvice, OptionAdvice
from ..schemas.matching import Match
from . import matching, requirements
from .llm import LLMError, call_llm_json

log = logging.getLogger(__name__)

TOP_OPTIONS = 5
SUMMARY_MAX_WORDS = 80
CACHE_TTL = timedelta(minutes=10)
CACHE_LIMIT = 1_000

SYSTEM_PROMPT = """You help an industrial buyer compare supplier options for a by-product material.
Rules:
- Use ONLY the numbers given in the input JSON, written exactly as given. Never calculate, round, convert, total or estimate a new number.
- Never judge technical suitability or say a material will work; the companies must verify that themselves.
- Say when data is missing: price on request (null price), quantity not provided, missing spec fields, no ratings yet, or an estimated road distance.
- Refer to options as "Option N". Do not name companies.
- A hazardous option needs an SPCB-authorised receiver; mention it as a check, not a verdict.
Reply with one JSON object only, no other text:
{"best_pick_listing_id": <listing_id from the input or null>,
 "summary": "<at most 80 words>",
 "per_option": [{"listing_id": <id>, "pros": ["..."], "cons": ["..."], "next_step": "..."}],
 "questions_to_ask_supplier": ["..."]}"""

# A number not glued to a letter (so "SiO2" or "CO2" are not numbers): 1,200 / 620.50 / 80.
_NUMBER = re.compile(r"(?<![A-Za-z\d.])\d[\d,]*(?:\.\d+)?")


@dataclass
class _Cached:
    fingerprint: str
    created: datetime
    advice: Advice


_cache: dict[int, _Cached] = {}


def numbers_in(text: str) -> set[float]:
    found = set()
    for raw in _NUMBER.findall(text):
        try:
            found.add(float(raw.replace(",", "")))
        except ValueError:
            continue
    return found


def _uses_only(text: str, allowed: set[float]) -> bool:
    return numbers_in(text) <= allowed


def validate(reply: LLMAdvice, facts: AdvisorInput, names: dict[int, str]) -> Advice:
    """Keep only the parts of the reply whose numbers all appear in the input and whose listing ids are real."""
    allowed = numbers_in(facts.model_dump_json()) | {float(o.option) for o in facts.options}
    by_id = {o.listing_id: o for o in facts.options}
    dropped = 0

    def keep(texts: list[str]) -> list[str]:
        nonlocal dropped
        kept = [t.strip() for t in texts if t.strip() and _uses_only(t, allowed)]
        dropped += len([t for t in texts if t.strip()]) - len(kept)
        return kept

    summary = (reply.summary or "").strip() or None
    if summary is not None and (not _uses_only(summary, allowed) or len(summary.split()) > SUMMARY_MAX_WORDS):
        summary, dropped = None, dropped + 1

    best = reply.best_pick_listing_id
    if best is not None and best not in by_id:
        best, dropped = None, dropped + 1

    options: list[OptionAdvice] = []
    seen: set[int] = set()
    for item in reply.per_option:
        if item.listing_id not in by_id or item.listing_id in seen:
            dropped += 1
            continue
        seen.add(item.listing_id)
        step = (item.next_step or "").strip() or None
        if step is not None and not _uses_only(step, allowed):
            step, dropped = None, dropped + 1
        options.append(
            OptionAdvice(
                option=by_id[item.listing_id].option,
                listing_id=item.listing_id,
                company_name=names[item.listing_id],
                pros=keep(item.pros),
                cons=keep(item.cons),
                next_step=step,
            )
        )
    options.sort(key=lambda o: o.option)

    return Advice(
        best_pick_listing_id=best,
        summary=summary,
        per_option=options,
        questions_to_ask_supplier=keep(reply.questions_to_ask_supplier),
        dropped=dropped,
        generated_at=datetime.now(UTC),
    )


def _missing_spec(spec: dict | None, listing: Listing | None) -> list[str]:
    if not spec or listing is None:
        return []
    return [matching.spec_label(key)[0] for key in spec if matching.listing_value(listing, key) is None]


def advisor_input(db: Session, requirement_spec: dict | None, need, max_price, rate, top: list[Match]) -> AdvisorInput:
    listings = {l.id: l for l in db.scalars(select(Listing).where(Listing.id.in_([m.listing_id for m in top])))}
    return AdvisorInput(
        need_tonnes_per_month=need,
        max_price_per_tonne=max_price,
        freight_rate_per_tonne_km=rate,
        options=[
            AdvisorOption(
                option=i,
                listing_id=m.listing_id,
                score=m.score,
                reasons=[r.text for r in m.reasons],
                material_price_per_tonne=m.cost.price_per_tonne,
                freight_per_tonne=m.cost.freight_per_tonne,
                delivered_per_tonne=m.cost.delivered_per_tonne,
                road_km=m.route.road_km,
                road_km_estimated=m.route.estimated,
                quantity_tonnes_per_month=m.quantity_tonnes_per_month,
                missing_spec_fields=_missing_spec(requirement_spec, listings.get(m.listing_id)),
                is_hazardous=m.is_hazardous,
                trust_score=m.trust_score,
            )
            for i, m in enumerate(top, start=1)
        ],
    )


def _prompt(facts: AdvisorInput) -> str:
    return (
        "Compare these options for the buyer. Option 1 has the highest match score.\n"
        "Null means not provided. Prices, freight and delivered costs are ₹ per tonne; freight uses an assumed rate.\n\n"
        f"{facts.model_dump_json(indent=1)}"
    )


def advise(db: Session, user: User, requirement_id: int, now: datetime | None = None) -> AdviceOut:
    """Advice for one of the buyer's requirements. Cached for 10 minutes; regenerated as soon as the matches change."""
    requirement = requirements.get_own(db, user, requirement_id)
    result = matching.find_matches(db, user, requirement_id, "score")
    top = result.matches[:TOP_OPTIONS]
    if not top:
        return AdviceOut(requirement_id=requirement_id, advice=None, unavailable_reason="No matches to compare yet.")

    facts = advisor_input(db, requirement.spec, requirement.quantity_tonnes_per_month, requirement.max_price_per_tonne, result.freight_rate_per_tonne_km, top)
    fingerprint = hashlib.sha256(facts.model_dump_json().encode()).hexdigest()
    now = now or datetime.now(UTC)
    cached = _cache.get(requirement_id)
    if cached and cached.fingerprint == fingerprint and now - cached.created < CACHE_TTL:
        return AdviceOut(requirement_id=requirement_id, advice=cached.advice, unavailable_reason=None)

    try:
        reply = call_llm_json(_prompt(facts), LLMAdvice, system=SYSTEM_PROMPT)
    except LLMError as e:
        log.warning("AI advisor unavailable for requirement %s: %s", requirement_id, e.detail)
        return AdviceOut(requirement_id=requirement_id, advice=None, unavailable_reason=e.detail)

    advice = validate(reply, facts, {m.listing_id: m.company_name for m in top})
    if advice.summary is None and not advice.per_option and not advice.questions_to_ask_supplier:
        return AdviceOut(requirement_id=requirement_id, advice=None, unavailable_reason="The AI suggestion did not pass the number checks.")
    if len(_cache) > CACHE_LIMIT:
        _cache.clear()
    _cache[requirement_id] = _Cached(fingerprint=fingerprint, created=now, advice=advice)
    return AdviceOut(requirement_id=requirement_id, advice=advice, unavailable_reason=None)

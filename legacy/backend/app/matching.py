"""Hybrid, explainable matching engine.

Step 1  Normalisation (normalize.py) gives each listing an AI/rule-derived material category in
        addition to the category the supplier selected.
Step 2  Deterministic filters: category, radius (PostGIS geodesic distance), budget, quantity, and
        hard violations of stated specifications.
Step 3  Weighted, explainable score (weights configurable per user).
Step 4  Labels. Missing specifications are never treated as satisfied.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from geoalchemy2 import functions as gfn
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from .models import BuyerRequirement, IndustrialFacility, MatchResult, MaterialListing
from .normalize import CATEGORY_META

DEFAULT_WEIGHTS = {"category": 35, "quantity": 25, "specification": 20, "price": 10, "location": 10}

CORE_SPECS = {
    "moisture_pct": "Moisture content",
    "purity_pct": "Purity",
    "chemical_composition": "Chemical composition",
}
SPEC_LABELS = {
    **CORE_SPECS,
    "loi_pct": "Loss on ignition",
    "sio2_pct": "SiO₂ content",
    "cao_pct": "CaO content",
    "particle_size_um": "Particle size",
    "gcv_kcal_kg": "Gross calorific value",
}

LABEL_POTENTIAL = "Potential Match"
LABEL_VERIFY = "Requires Technical Verification"
LABEL_INSUFFICIENT = "Insufficient Information"


def resolve_weights(prefs: dict | None) -> dict[str, float]:
    w = dict(DEFAULT_WEIGHTS)
    for k, v in ((prefs or {}).get("matching_weights") or {}).items():
        if k in w and isinstance(v, (int, float)) and v >= 0:
            w[k] = float(v)
    if sum(w.values()) <= 0:
        w = dict(DEFAULT_WEIGHTS)
    return w


def parse_constraints(required_specs: dict | None) -> list[tuple[str, str, float]]:
    """{"moisture_pct_max": 5, "purity_pct_min": 90} -> [("moisture_pct", "max", 5.0), ...]"""
    out = []
    for k, v in (required_specs or {}).items():
        if v in (None, "") or not (k.endswith("_max") or k.endswith("_min")):
            continue
        try:
            out.append((k[:-4], k[-3:], float(v)))
        except (TypeError, ValueError):
            continue
    return out


def listing_category_slug(listing: MaterialListing) -> tuple[str, str | None]:
    """(declared slug, normalised slug or None)."""
    norm = (listing.ai_normalized or {}).get("category_slug")
    return listing.category.slug, norm


def fmt_t(x: float) -> str:
    return f"{x:,.0f} t"


def fmt_inr(x: float) -> str:
    return f"₹{x:,.0f}"


@dataclass
class Evaluation:
    listing: MaterialListing
    distance_km: float
    included: bool
    exclusion_reason: str | None = None
    score: float = 0.0
    breakdown: dict = field(default_factory=dict)
    reasons: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)
    label: str = LABEL_VERIFY


def evaluate(listing: MaterialListing, req: BuyerRequirement, distance_km: float, weights: dict) -> Evaluation:
    ev = Evaluation(listing=listing, distance_km=distance_km, included=False)
    req_slug = req.category.slug if req.category else (req.ai_normalized or {}).get("category_slug", "other")
    req_name = CATEGORY_META.get(req_slug, CATEGORY_META["other"])["name"]
    declared, normalised = listing_category_slug(listing)

    # ---- Category (filter + score) -------------------------------------------------------------
    if declared == req_slug:
        cat_score = 1.0
        ev.reasons.append(f"Listed in the requested category: {req_name}")
        if normalised and normalised != req_slug:
            cat_score = 0.85
            ev.reasons.append(
                f"Note: description normalisation suggests {CATEGORY_META[normalised]['name']} — confirm with supplier"
            )
    elif normalised == req_slug and req_slug != "other":
        cat_score = 0.9
        ev.reasons.append(
            f"Description normalised to {req_name} (supplier listed it as "
            f"“{CATEGORY_META[declared]['name']}”)"
        )
    elif (
        req.include_related
        and CATEGORY_META[declared]["family"] == CATEGORY_META.get(req_slug, {}).get("family")
        and req_slug != "other"
    ):
        cat_score = 0.5
        ev.reasons.append(f"Related material in the same family as {req_name}")
    else:
        ev.exclusion_reason = "Different material category"
        return ev

    # ---- Location (filter + score). Radius uses geodesic distance; road distance comes from OSRM.
    if distance_km > req.radius_km:
        ev.exclusion_reason = f"Outside {req.radius_km:.0f} km search radius ({distance_km:.0f} km)"
        return ev
    loc_score = max(0.0, 1 - distance_km / req.radius_km)
    ev.reasons.append(
        f"{distance_km:.0f} km straight-line from {req.location_name} (within {req.radius_km:.0f} km radius)"
    )

    # ---- Price (filter + score) --------------------------------------------------------------
    price = listing.price_per_tonne
    if req.max_price_per_tonne:
        if price > req.max_price_per_tonne:
            ev.exclusion_reason = f"Material price {fmt_inr(price)}/t exceeds budget {fmt_inr(req.max_price_per_tonne)}/t"
            return ev
        headroom = (req.max_price_per_tonne - price) / req.max_price_per_tonne
        price_score = 0.5 + 0.5 * headroom
        ev.reasons.append(
            f"Material price {fmt_inr(price)}/t is within the {fmt_inr(req.max_price_per_tonne)}/t budget"
            + (f" ({headroom:.0%} below)" if headroom >= 0.01 else "")
        )
    else:
        price_score = 0.5
        ev.reasons.append("No budget set — price scored neutrally")

    # ---- Quantity (filter + score) -----------------------------------------------------------
    qty, need = listing.quantity_tonnes, req.quantity_tonnes
    coverage = qty / need if need else 0
    if coverage < 1 and not req.allow_partial:
        ev.exclusion_reason = f"Only {fmt_t(qty)} available of {fmt_t(need)} required"
        return ev
    qty_score = min(1.0, coverage)
    if coverage >= 1:
        ev.reasons.append(f"{fmt_t(qty)} available covers the full {fmt_t(need)} requirement")
    else:
        ev.reasons.append(f"Partial supply: {fmt_t(qty)} covers {coverage:.0%} of {fmt_t(need)}")

    # ---- Specifications (hard violations filter; missing values never count as met) ----------
    specs = {s.key: s for s in listing.specifications}
    constraints = parse_constraints(req.required_specs)
    aligned = 0
    missing_constraint_labels = []
    for key, op, target in constraints:
        label = SPEC_LABELS.get(key, key)
        spec = specs.get(key)
        if spec is None or spec.value_num is None:
            missing_constraint_labels.append(label)
            continue
        ok = spec.value_num <= target if op == "max" else spec.value_num >= target
        sym = "≤" if op == "max" else "≥"
        if not ok:
            ev.exclusion_reason = f"{label} {spec.value_num:g}{spec.unit or ''} does not meet {sym} {target:g}{spec.unit or ''} requirement"
            return ev
        aligned += 1
        ev.reasons.append(f"Stated {label.lower()} {spec.value_num:g}{spec.unit or ''} meets {sym} {target:g}{spec.unit or ''} requirement")

    core_present = [k for k in CORE_SPECS if k in specs]
    if constraints:
        # Stated values that meet the buyer's constraints count most; general completeness still matters.
        spec_score = 0.6 * (aligned / len(constraints)) + 0.4 * (len(core_present) / len(CORE_SPECS))
    else:
        spec_score = len(core_present) / len(CORE_SPECS)

    for label in missing_constraint_labels:
        ev.missing.append(f"{label} not provided (required by buyer)")
    for k, label in CORE_SPECS.items():
        if k not in specs and label not in missing_constraint_labels:
            ev.missing.append(f"{label} not provided")
    if not listing.physical_state:
        ev.missing.append("Physical state not specified")
    if not listing.documents:
        ev.missing.append("No supporting documents uploaded")

    # ---- Score -------------------------------------------------------------------------------
    comps = {
        "category": cat_score,
        "quantity": qty_score,
        "specification": spec_score,
        "price": price_score,
        "location": loc_score,
    }
    total_w = sum(weights.values())
    ev.breakdown = {
        k: {"value": round(v, 3), "weight": weights[k], "points": round(100 * weights[k] * v / total_w, 1)}
        for k, v in comps.items()
    }
    ev.score = round(sum(b["points"] for b in ev.breakdown.values()), 1)

    # ---- Label -------------------------------------------------------------------------------
    if (constraints and aligned == 0) or not core_present:
        ev.label = LABEL_INSUFFICIENT
    elif missing_constraint_labels or len(core_present) < len(CORE_SPECS) or listing.review_status != "information_complete":
        ev.label = LABEL_VERIFY
    else:
        ev.label = LABEL_POTENTIAL
    ev.included = True
    return ev


def _listing_query(point_wkt_geog):
    dist = (gfn.ST_Distance(IndustrialFacility.location, point_wkt_geog) / 1000.0).label("distance_km")
    return (
        select(MaterialListing, dist)
        .join(IndustrialFacility, MaterialListing.facility_id == IndustrialFacility.id)
        .where(MaterialListing.status == "active")
        .options(
            selectinload(MaterialListing.specifications),
            selectinload(MaterialListing.category),
            selectinload(MaterialListing.facility),
            selectinload(MaterialListing.supplier),
        )
    )


def run_matching(db: Session, req: BuyerRequirement, weights: dict) -> dict:
    rows = db.execute(_listing_query(req.location)).all()
    included, excluded = [], []
    for listing, dist in rows:
        ev = evaluate(listing, req, float(dist), weights)
        (included if ev.included else excluded).append(ev)

    included.sort(key=lambda e: e.score, reverse=True)

    db.execute(delete(MatchResult).where(MatchResult.requirement_id == req.id))
    for ev in included:
        db.add(
            MatchResult(
                requirement_id=req.id,
                listing_id=ev.listing.id,
                score=ev.score,
                breakdown=ev.breakdown,
                reasons=ev.reasons,
                missing_info=ev.missing,
                label=ev.label,
                straight_line_km=round(ev.distance_km, 2),
            )
        )
    db.commit()

    # Only surface exclusions for listings that were at least in the right material category,
    # so buyers can see why a relevant supplier was filtered out.
    relevant_excluded = [e for e in excluded if e.exclusion_reason != "Different material category"]
    return {
        "evaluated": len(rows),
        "matched": len(included),
        "excluded": [
            {
                "listing_id": e.listing.id,
                "listing_name": e.listing.name,
                "facility_name": e.listing.facility.name,
                "reason": e.exclusion_reason,
            }
            for e in relevant_excluded
        ],
    }


def potential_buyers_for_listing(db: Session, listing: MaterialListing) -> list[dict]:
    """Reverse matching for suppliers: which active buyer requirements would this listing satisfy?"""
    point = listing.facility.location
    dist = (gfn.ST_Distance(BuyerRequirement.location, point) / 1000.0).label("distance_km")
    rows = db.execute(
        select(BuyerRequirement, dist)
        .where(BuyerRequirement.status == "active")
        .options(selectinload(BuyerRequirement.category), selectinload(BuyerRequirement.buyer))
    ).all()
    out = []
    for req, d in rows:
        ev = evaluate(listing, req, float(d), resolve_weights(req.buyer.preferences))
        if ev.included:
            out.append(
                {
                    "requirement_id": req.id,
                    "buyer_organization": req.buyer.organization,
                    "material": req.material_text,
                    "quantity_tonnes": req.quantity_tonnes,
                    "application": req.application,
                    "location_name": req.location_name,
                    "distance_km": round(ev.distance_km, 1),
                    "score": ev.score,
                    "label": ev.label,
                    "is_demo": req.is_demo,
                }
            )
    return sorted(out, key=lambda x: x["score"], reverse=True)

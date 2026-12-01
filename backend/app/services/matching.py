"""Rules-based matching of supplier listings to a buyer requirement. Every point has a reason.

Score 0–100:
- material 35: same material 35; alias or same category 20 (unrelated materials are not candidates)
- quantity 20: share of the buyer's tonnes/month the listing covers
- spec 25: shared equally by the required ranges; met = full share, not provided = half, failed = excluded
- distance 10: closer is better, 0 at the buyer's maximum distance
- trust 10: trust score (0–5) scaled to 10; 5 when the company has no ratings yet
"""
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Literal

from sqlalchemy import Float, cast, func, select
from sqlalchemy.orm import Session, selectinload

from ..models import Alert, Company, Enquiry, Facility, Listing, ListingStatus, Requirement, RequirementStatus, User, UserRole
from ..schemas.catalogue import DataSourceRead
from ..schemas.common import GeoPoint
from ..schemas.matching import Excluded, Match, MatchesOut, Reason, ScoreBreakdown, SortBy, SpecFit
from . import cost, routing
from .composition import read_composition
from .errors import ServiceError
from .requirements import get_own as get_own_requirement

MATERIAL_EXACT, MATERIAL_RELATED = 35, 20
QUANTITY, SPEC, DISTANCE, TRUST, TRUST_NEUTRAL = 20, 25, 10, 10, 5
TRUST_SCALE = 5.0
TOP_N = 20
ALERT_MIN_SCORE = 60
MATCHABLE = (ListingStatus.active, ListingStatus.unclaimed_public)

SpecResult = Literal["met", "unknown", "failed"]


@dataclass
class Scored:
    score: int
    breakdown: ScoreBreakdown
    spec_fit: SpecFit
    reasons: list[Reason]


@dataclass
class Failed:
    reason: str


def _num(v: float | Decimal) -> str:
    """8.0 → "8", 8.25 → "8.25", 1200 → "1,200"."""
    return f"{float(v):,.2f}".rstrip("0").rstrip(".")


# --- Rules -------------------------------------------------------------------


def material_points(requirement: Requirement, listing: Listing) -> tuple[int, Reason] | None:
    """None when the listing's material is unrelated to what the buyer asked for."""
    offered = listing.material
    asked = requirement.material_name or (requirement.material.name if requirement.material else None)
    if (requirement.material_id is not None and requirement.material_id == listing.material_id) or (
        asked and asked.strip().lower() == offered.name.lower()
    ):
        return MATERIAL_EXACT, Reason(kind="good", text=f"Same material: {offered.name}")
    wanted = {n.strip().lower() for n in [asked, *(requirement.material.aliases if requirement.material else [])] if n}
    names = {offered.name.lower(), *(a.strip().lower() for a in offered.aliases)}
    if asked and wanted & names:
        return MATERIAL_RELATED, Reason(kind="good", text=f"Listed as {offered.name}, also known as {asked}")
    if requirement.category.strip().lower() == offered.category.strip().lower():
        return MATERIAL_RELATED, Reason(kind="good", text=f"Same category: {offered.category}")
    return None


def quantity_points(need: Decimal, offered: Decimal | None) -> tuple[int, Reason]:
    if offered is None:
        return 0, Reason(kind="verify", text="Quantity not provided — verify")
    share = offered / need
    points = round(QUANTITY * min(share, Decimal(1)))
    if share >= 1:
        return points, Reason(kind="good", text=f"Quantity {_num(offered)} t/month covers your full need of {_num(need)} t/month")
    return points, Reason(kind="verify", text=f"Quantity {_num(offered)} t/month covers {round(share * 100)}% of need")


def spec_label(key: str) -> tuple[str, str]:
    """("moisture_pct") → ("Moisture", "%"); ("SiO2_pct") → ("SiO2", "%")."""
    unit = "%" if key.lower().endswith("_pct") else ""
    name = (key[:-4] if unit else key).replace("_", " ")
    return (name[:1].upper() + name[1:] if name.islower() else name), unit


def listing_value(listing: Listing, key: str) -> tuple[float, float] | None:
    """The listing's (low, high) value for a spec key, from its properties or composition. None if not provided."""
    for k, v in (listing.properties or {}).items():
        if k.lower() == key.lower() and not isinstance(v, bool):
            try:
                value = float(v)
            except (TypeError, ValueError):
                return None
            return value, value
    if key.lower().endswith("_pct"):
        component = key[:-4].strip().lower()
        for c in read_composition(listing.composition)[0]:
            if c.component.strip().lower() == component:
                low = c.percent_min if c.percent_min is not None else c.percent_max
                high = c.percent_max if c.percent_max is not None else c.percent_min
                return None if low is None or high is None else (low, high)
    return None


def check_spec(key: str, required: dict[str, Any], have: tuple[float, float] | None) -> tuple[SpecResult, str]:
    label, unit = spec_label(key)
    lo_req, hi_req = required.get("min"), required.get("max")
    if have is None:
        return "unknown", f"{label} not provided — verify"
    low, high = have
    shown = f"{_num(low)}{unit}" if low == high else f"{_num(low)}–{_num(high)}{unit}"
    if lo_req is not None and high < lo_req:
        return "failed", f"{label} {shown} is below the {_num(lo_req)}{unit} minimum"
    if hi_req is not None and low > hi_req:
        return "failed", f"{label} {shown} is above the {_num(hi_req)}{unit} maximum"
    if (lo_req is None or low >= lo_req) and (hi_req is None or high <= hi_req):
        if lo_req is not None and hi_req is not None:
            return "met", f"{label} {shown} within {_num(lo_req)}–{_num(hi_req)}{unit}"
        if hi_req is not None:
            return "met", f"{label} {shown} ≤ {_num(hi_req)}{unit} max"
        return "met", f"{label} {shown} ≥ {_num(lo_req)}{unit} min"
    return "unknown", f"{label} {shown} is partly outside the required range — verify"


def distance_points(km: Decimal, max_km: Decimal) -> tuple[int, Reason]:
    points = round(DISTANCE * max(Decimal(0), 1 - km / max_km))
    return points, Reason(kind="good", text=f"{_num(round(km))} km away in a straight line")


def trust_points(trust_score: float | None) -> tuple[int, Reason]:
    if trust_score is None:
        return TRUST_NEUTRAL, Reason(kind="verify", text="No ratings yet — neutral trust score")
    return round(TRUST * min(trust_score, TRUST_SCALE) / TRUST_SCALE), Reason(kind="good", text=f"Trust score {trust_score:.1f} / 5")


def score_listing(requirement: Requirement, listing: Listing, straight_line_km: Decimal, buyer_spcb_authorised: bool) -> Scored | Failed | None:
    """Score one listing against one requirement. None = unrelated material; Failed = a spec range is explicitly not met."""
    material = material_points(requirement, listing)
    if material is None:
        return None
    material_pts, material_reason = material

    spec = requirement.spec or {}
    met = unknown = 0
    spec_reasons: list[Reason] = []
    for key, required in spec.items():
        result, text = check_spec(key, required, listing_value(listing, key))
        if result == "failed":
            return Failed(reason=text)
        met += result == "met"
        unknown += result == "unknown"
        spec_reasons.append(Reason(kind="good" if result == "met" else "verify", text=text))
    spec_pts = round(SPEC * (met + unknown / 2) / len(spec)) if spec else SPEC

    quantity_pts, quantity_reason = quantity_points(requirement.quantity_tonnes_per_month, listing.quantity_tonnes_per_month)
    distance_pts, distance_reason = distance_points(straight_line_km, requirement.max_distance_km)
    trust_pts, trust_reason = trust_points(listing.facility.company.trust_score)

    reasons = [material_reason, quantity_reason, *spec_reasons, distance_reason, trust_reason]
    if listing.is_hazardous and not buyer_spcb_authorised:
        reasons.insert(0, Reason(kind="warning", text="Hazardous material: only an SPCB-authorised receiver can take it, and your company is not marked as authorised"))
    breakdown = ScoreBreakdown(material=material_pts, quantity=quantity_pts, spec=spec_pts, distance=distance_pts, trust=trust_pts)
    return Scored(
        score=material_pts + quantity_pts + spec_pts + distance_pts + trust_pts,
        breakdown=breakdown,
        spec_fit=SpecFit(met=met, unknown=unknown, total=len(spec)),
        reasons=reasons,
    )


# --- Queries -----------------------------------------------------------------


def _location_of(facility_id: int):
    return select(Facility.location).where(Facility.id == facility_id).scalar_subquery()


def _candidates(db: Session, requirement: Requirement) -> list[tuple[Listing, Decimal]]:
    """Listings open to buyers within the requirement's straight-line radius, with their distance in km."""
    here = _location_of(requirement.facility_id)
    km = (func.ST_Distance(Facility.location, here) / 1000).label("km")
    rows = db.execute(
        select(Listing, km)
        .join(Listing.facility)
        .where(
            Listing.status.in_(MATCHABLE),
            Facility.location.is_not(None),
            Facility.company_id != requirement.facility.company_id,
            func.ST_DWithin(Facility.location, here, float(requirement.max_distance_km) * 1000),
        )
        .options(
            selectinload(Listing.material),
            selectinload(Listing.data_source),
            selectinload(Listing.facility).selectinload(Facility.company),
        )
    ).all()
    return [(listing, Decimal(str(distance)).quantize(Decimal("0.1"))) for listing, distance in rows]


def _sort(matches: list[Match], sort: SortBy) -> list[Match]:
    if sort == "delivered_cost":
        # Priced listings first, cheapest delivered first; "Price on request" after them by score.
        return sorted(matches, key=lambda m: (m.cost.delivered_per_tonne is None, m.cost.delivered_per_tonne or 0, -m.score))
    return matches


def find_matches(db: Session, user: User, requirement_id: int, sort: SortBy = "score") -> MatchesOut:
    requirement = get_own_requirement(db, user, requirement_id)
    buyer_location = GeoPoint.from_db(requirement.facility.location)
    if buyer_location is None:
        raise ServiceError(422, "Add a map location to this facility to see matches.")
    company = db.get(Company, requirement.facility.company_id)
    spcb = bool(company and company.spcb_authorised)

    scored: list[tuple[Listing, Decimal, Scored]] = []
    excluded: list[Excluded] = []
    for listing, km in _candidates(db, requirement):
        result = score_listing(requirement, listing, km, spcb)
        if isinstance(result, Failed):
            excluded.append(
                Excluded(listing_id=listing.id, company_name=listing.facility.company.name, material_name=listing.material.name, reason=result.reason)
            )
        elif result is not None:
            scored.append((listing, km, result))
    scored.sort(key=lambda row: (-row[2].score, row[1], row[0].id))
    top = scored[:TOP_N]

    # Candidates always have a location (filtered in SQL).
    points = [GeoPoint.model_validate(GeoPoint.from_db(listing.facility.location)) for listing, _, _ in top]
    routes = routing.road_routes(buyer_location, points, [km for _, km, _ in top])
    rate = cost.freight_rate()
    quoted = {listing_id: enquiry_id for listing_id, enquiry_id in db.execute(select(Enquiry.listing_id, Enquiry.id).where(Enquiry.requirement_id == requirement.id))}

    matches = [
        Match(
            listing_id=listing.id,
            title=listing.title,
            material_name=listing.material.name,
            material_category=listing.material.category,
            listing_status=listing.status,
            company_id=listing.facility.company_id,
            company_name=listing.facility.company.name,
            company_claimed=listing.facility.company.claimed,
            city=listing.facility.city or listing.facility.company.city,
            location=point,
            is_hazardous=listing.is_hazardous,
            quantity_tonnes_per_month=listing.quantity_tonnes_per_month,
            trust_score=listing.facility.company.trust_score,
            score=result.score,
            breakdown=result.breakdown,
            spec_fit=result.spec_fit,
            reasons=result.reasons,
            straight_line_km=km,
            route=route,
            cost=cost.match_cost(listing.price_per_tonne, route.road_km, rate, requirement.quantity_tonnes_per_month),
            source=DataSourceRead.model_validate(listing.data_source) if listing.data_source else None,
            quote_requested=listing.id in quoted,
            enquiry_id=quoted.get(listing.id),
        )
        for (listing, km, result), point, route in zip(top, points, routes, strict=True)
    ]
    return MatchesOut(
        requirement_id=requirement.id,
        buyer_location=buyer_location,
        sort=sort,
        freight_rate_per_tonne_km=rate,
        matches=_sort(matches, sort),
        excluded_count=len(excluded),
        excluded=excluded,
    )


def alert_buyers(db: Session, listing: Listing) -> int:
    """When a listing is active, alert buyers whose open requirements it matches with score ≥ 60. Returns alerts created."""
    if listing.status != ListingStatus.active:
        return 0
    here = _location_of(listing.facility_id)
    km = (func.ST_Distance(Facility.location, here) / 1000).label("km")
    rows = db.execute(
        select(Requirement, km)
        .join(Requirement.facility)
        .where(
            Requirement.status == RequirementStatus.open,
            Facility.location.is_not(None),
            Facility.company_id != listing.facility.company_id,
            func.ST_DWithin(Facility.location, here, cast(Requirement.max_distance_km, Float) * 1000),
        )
        .options(selectinload(Requirement.material), selectinload(Requirement.facility))
    ).all()
    created = 0
    for requirement, distance in rows:
        # The alert is about fit, so the buyer's SPCB status (a warning, not points) doesn't matter here.
        result = score_listing(requirement, listing, Decimal(str(distance)), buyer_spcb_authorised=True)
        if not isinstance(result, Scored) or result.score < ALERT_MIN_SCORE:
            continue
        buyers = db.scalars(select(User.id).where(User.company_id == requirement.facility.company_id, User.role == UserRole.buyer))
        for user_id in buyers:
            exists = db.scalar(
                select(Alert.id).where(Alert.user_id == user_id, Alert.listing_id == listing.id, Alert.requirement_id == requirement.id)
            )
            if exists is None:
                db.add(Alert(user_id=user_id, listing_id=listing.id, requirement_id=requirement.id))
                created += 1
    db.commit()
    return created

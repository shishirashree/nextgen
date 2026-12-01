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
from itertools import combinations
from typing import Any, Literal

from sqlalchemy import Float, cast, func, select
from sqlalchemy.orm import Session, selectinload

from ..models import (
    Alert,
    Company,
    Enquiry,
    Facility,
    Listing,
    ListingStatus,
    ProducerScale,
    Requirement,
    RequirementStatus,
    User,
    UserRole,
)
from ..schemas.catalogue import DataSourceRead
from ..schemas.common import GeoPoint
from ..schemas.matching import (
    CombinedOption,
    CombinedOut,
    CombinedPart,
    Excluded,
    Match,
    MatchesOut,
    NearbyBuyer,
    NearbyBuyersOut,
    NearbyFacility,
    Reason,
    ScoreBreakdown,
    SharedTruck,
    SortBy,
    SpecFit,
)
from . import cost, requirements, routing
from .composition import read_composition
from .errors import ServiceError
from .facilities import company_id as own_company_id

MATERIAL_EXACT, MATERIAL_RELATED = 35, 20
QUANTITY, SPEC, DISTANCE, TRUST, TRUST_NEUTRAL = 20, 25, 10, 10, 5
TRUST_SCALE = 5.0
TOP_N = 20
ALERT_MIN_SCORE = 60
NEARBY_KM = 150  # supplier "Nearby Buyers" radius, also capped by each buyer's own maximum distance
MAX_PARTS = 3  # a combined option uses at most 3 suppliers
MATCHABLE = (ListingStatus.active, ListingStatus.unclaimed_public)

SpecResult = Literal["met", "unknown", "failed"]
Audience = Literal["buyer", "supplier"]  # whose screen the reasons are written for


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


def no_lab_report(listing: Listing) -> bool:
    """A small producer's listing without an SDS or test report: buyers see "No lab report — sample test needed"."""
    return listing.facility.company.producer_scale == ProducerScale.micro_rural and listing.document_path is None and listing.extraction_id is None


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


def quantity_points(need: Decimal, offered: Decimal | None, audience: Audience = "buyer") -> tuple[int, Reason]:
    if offered is None:
        return 0, Reason(kind="verify", text="Quantity not provided — verify")
    share = offered / need
    points = round(QUANTITY * min(share, Decimal(1)))
    if share >= 1:
        whose = "your" if audience == "buyer" else "the buyer's"
        return points, Reason(kind="good", text=f"Quantity {_num(offered)} t/month covers {whose} full need of {_num(need)} t/month")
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


def trust_points(trust_score: float | None, audience: Audience = "buyer") -> tuple[int, Reason]:
    """The supplier's trust score. On the supplier's own screen it is "your" score."""
    whose = "Trust score" if audience == "buyer" else "Your trust score"
    if trust_score is None:
        text = "No ratings yet — neutral trust score" if audience == "buyer" else "You have no ratings yet — neutral trust score"
        return TRUST_NEUTRAL, Reason(kind="verify", text=text)
    return round(TRUST * min(trust_score, TRUST_SCALE) / TRUST_SCALE), Reason(kind="good", text=f"{whose} {trust_score:.1f} / 5")


def hazard_warning(audience: Audience) -> Reason:
    if audience == "buyer":
        return Reason(kind="warning", text="Hazardous material: only an SPCB-authorised receiver can take it, and your company is not marked as authorised")
    return Reason(kind="warning", text="Hazardous material: this buyer is not marked as SPCB-authorised, so a deal can't be agreed until they are")


def score_listing(
    requirement: Requirement, listing: Listing, straight_line_km: Decimal, buyer_spcb_authorised: bool, audience: Audience = "buyer"
) -> Scored | Failed | None:
    """Score one listing against one requirement. None = unrelated material; Failed = a spec range is explicitly not met.

    The score is the same for both sides; `audience` only words the reasons for the buyer's or the supplier's screen.
    """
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

    quantity_pts, quantity_reason = quantity_points(requirement.quantity_tonnes_per_month, listing.quantity_tonnes_per_month, audience)
    distance_pts, distance_reason = distance_points(straight_line_km, requirement.max_distance_km)
    trust_pts, trust_reason = trust_points(listing.facility.company.trust_score, audience)

    reasons = [material_reason, quantity_reason, *spec_reasons, distance_reason, trust_reason]
    if listing.is_hazardous and not buyer_spcb_authorised:
        reasons.insert(0, hazard_warning(audience))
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


def find_matches(
    db: Session, user: User, requirement_id: int, sort: SortBy = "score", current_price: Decimal | None = None
) -> MatchesOut:
    """`current_price` is the buyer's own ₹/t today (optional); when given, each match carries the saving."""
    requirement = requirements.get_own(db, user, requirement_id)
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
            cost=cost.match_cost(listing.price_per_tonne, route.road_km, rate, requirement.quantity_tonnes_per_month, current_price),
            source=DataSourceRead.model_validate(listing.data_source) if listing.data_source else None,
            quote_requested=listing.id in quoted,
            enquiry_id=quoted.get(listing.id),
            allow_cluster_pooling=listing.allow_cluster_pooling,
            no_lab_report=no_lab_report(listing),
        )
        for (listing, km, result), point, route in zip(top, points, routes, strict=True)
    ]
    return MatchesOut(
        requirement_id=requirement.id,
        buyer_location=buyer_location,
        sort=sort,
        freight_rate_per_tonne_km=rate,
        current_price_per_tonne=current_price,
        matches=_sort(matches, sort),
        excluded_count=len(excluded),
        excluded=excluded,
    )


# --- Combined suppliers ----------------------------------------------------------


def _poolable(m: Match) -> bool:
    """Active (so it can receive a quote request), pooling allowed by the supplier, and a stated quantity.
    Listings with a failed spec range never reach here: find_matches excludes them."""
    return m.listing_status == ListingStatus.active and m.allow_cluster_pooling and bool(m.quantity_tonnes_per_month)


def allocate(need: Decimal, parts: list[Match]) -> list[Decimal]:
    """Tonnes/month each part delivers, taken in the given order until the need is covered."""
    left, out = need, []
    for m in parts:
        take = min(m.quantity_tonnes_per_month or Decimal(0), left)
        out.append(take)
        left -= take
    return out


def weighted_delivered(parts: list[Match], tonnes: list[Decimal]) -> Decimal | None:
    """Tonnage-weighted delivered ₹/t; null if any part has no price."""
    if any(m.cost.delivered_per_tonne is None for m in parts) or sum(tonnes) <= 0:
        return None
    total = sum(((m.cost.delivered_per_tonne or Decimal(0)) * t for m, t in zip(parts, tonnes, strict=True)), Decimal(0))
    return (total / sum(tonnes)).quantize(cost.RUPEES)


def best_combination(need: Decimal, matches: list[Match]) -> list[Match] | None:
    """Up to 3 poolable listings that together cover the need, or None.

    Best = fewest suppliers, then the highest total score, then the lowest weighted delivered cost.
    Parts come back in score order (highest first), which is also the order tonnes are allocated in."""
    pool = sorted([m for m in matches if _poolable(m)], key=lambda m: (-m.score, m.listing_id))
    best: tuple[tuple, list[Match]] | None = None
    for size in range(2, MAX_PARTS + 1):
        for combo in combinations(pool, size):
            if sum((m.quantity_tonnes_per_month or Decimal(0) for m in combo), Decimal(0)) < need:
                continue
            parts = list(combo)
            delivered = weighted_delivered(parts, allocate(need, parts))
            key = (size, -sum(m.score for m in parts), delivered is None, delivered or Decimal(0))
            if best is None or key < best[0]:
                best = (key, parts)
        if best is not None:
            return best[1]
    return None


ROUTING_DOWN = "Road routing is unavailable right now, so the shared-truck estimate is hidden. Separate delivery costs are still shown."


def shared_truck(option: CombinedOption, buyer: GeoPoint, rate: Decimal, capacity: Decimal) -> SharedTruck | None:
    """One truck collecting every part in the order OSRM /trip finds, against each supplier sending its own trucks.
    None when OSRM is unavailable (no straight-line guess for a multi-stop route)."""
    parts = option.parts
    trip = routing.shared_trip([p.location for p in parts], buyer)
    if trip is None:
        return None
    total = option.total_tonnes_per_month
    separate = [(p.tonnes_allocated, p.road_km) for p in parts]
    shared_trips = cost.trips_needed(total, capacity)
    freight_shared = cost.truck_freight_per_tonne([(total, trip.road_km)], rate, capacity)
    freight_separate = cost.truck_freight_per_tonne(separate, rate, capacity)
    return SharedTruck(
        truck_capacity_tonnes=capacity,
        pickup_order=[parts[i].listing_id for i in trip.order[:-1]],
        route_geometry=trip.geometry,
        shared_km_per_trip=trip.road_km,
        shared_trips=shared_trips,
        shared_km_total=trip.road_km * shared_trips,
        shared_duration_hours=trip.duration_hours,
        separate_km_per_trip=sum((km for _, km in separate), Decimal(0)),
        separate_trips=sum(cost.trips_needed(t, capacity) for t, _ in separate),
        separate_km_total=sum((cost.trips_needed(t, capacity) * km for t, km in separate), Decimal(0)),
        separate_km_estimated=any(p.road_km_estimated for p in parts),
        freight_shared_per_tonne=freight_shared,
        freight_separate_per_tonne=freight_separate,
        saving_percent=cost.saving_percent(freight_separate, freight_shared),
    )


def combine_suppliers(
    db: Session, user: User, requirement_id: int, truck_capacity: Decimal = cost.DEFAULT_TRUCK_CAPACITY
) -> CombinedOut:
    """If no single active match covers the buyer's tonnes/month, the best set of up to 3 that do together.
    Each supplier delivers separately; a shared-truck estimate (OSRM /trip) is added when routing is available."""
    result = find_matches(db, user, requirement_id, "score")
    need = requirements.get_own(db, user, requirement_id).quantity_tonnes_per_month
    rate = result.freight_rate_per_tonne_km

    def out(combined: CombinedOption | None = None, message: str | None = None, covers: bool = False) -> CombinedOut:
        truck = shared_truck(combined, result.buyer_location, rate, truck_capacity) if combined else None
        return CombinedOut(
            requirement_id=requirement_id,
            need_tonnes_per_month=need,
            buyer_location=result.buyer_location,
            freight_rate_per_tonne_km=rate,
            single_supplier_covers=covers,
            combined=combined,
            message=message,
            shared_truck=truck,
            shared_truck_unavailable=ROUTING_DOWN if combined and truck is None else None,
        )

    if any(m.listing_status == ListingStatus.active and (m.quantity_tonnes_per_month or 0) >= need for m in result.matches):
        return out(message="A single supplier can cover your full need.", covers=True)
    parts = best_combination(need, result.matches)
    if parts is None:
        return out(message="No set of up to 3 active suppliers that allow combining covers your full need yet.")
    tonnes = allocate(need, parts)
    return out(
        CombinedOption(
            parts=[
                CombinedPart(
                    listing_id=m.listing_id,
                    company_id=m.company_id,
                    company_name=m.company_name,
                    material_name=m.material_name,
                    score=m.score,
                    location=m.location,
                    quantity_tonnes_per_month=m.quantity_tonnes_per_month or Decimal(0),
                    tonnes_allocated=t,
                    road_km=m.route.road_km,
                    road_km_estimated=m.route.estimated,
                    price_per_tonne=m.cost.price_per_tonne,
                    delivered_per_tonne=m.cost.delivered_per_tonne,
                    is_hazardous=m.is_hazardous,
                    no_lab_report=m.no_lab_report,
                    enquiry_id=m.enquiry_id,
                )
                for m, t in zip(parts, tonnes, strict=True)
            ],
            total_tonnes_per_month=sum(tonnes, Decimal(0)),
            weighted_delivered_per_tonne=weighted_delivered(parts, tonnes),
        )
    )


def _open_requirements_near(db: Session, listing: Listing, cap_km: float | None = None) -> list[tuple[Requirement, Decimal]]:
    """Open requirements of other companies whose facility is within the buyer's maximum distance of the listing
    (and within `cap_km`, when given), with the straight-line distance in km."""
    here = _location_of(listing.facility_id)
    km = (func.ST_Distance(Facility.location, here) / 1000).label("km")
    radius_km = cast(Requirement.max_distance_km, Float)
    if cap_km is not None:
        radius_km = func.least(radius_km, cap_km)
    rows = db.execute(
        select(Requirement, km)
        .join(Requirement.facility)
        .where(
            Requirement.status == RequirementStatus.open,
            Facility.location.is_not(None),
            Facility.company_id != listing.facility.company_id,
            func.ST_DWithin(Facility.location, here, radius_km * 1000),
        )
        .options(selectinload(Requirement.material), selectinload(Requirement.facility).selectinload(Facility.company))
    ).all()
    return [(requirement, Decimal(str(distance)).quantize(Decimal("0.1"))) for requirement, distance in rows]


def _add_alerts(db: Session, user_ids: list[int], listing_id: int, requirement_id: int) -> int:
    created = 0
    for user_id in user_ids:
        exists = db.scalar(select(Alert.id).where(Alert.user_id == user_id, Alert.listing_id == listing_id, Alert.requirement_id == requirement_id))
        if exists is None:
            db.add(Alert(user_id=user_id, listing_id=listing_id, requirement_id=requirement_id))
            created += 1
    return created


def _users(db: Session, company_id: int, role: UserRole) -> list[int]:
    return list(db.scalars(select(User.id).where(User.company_id == company_id, User.role == role)))


def _strong(requirement: Requirement, listing: Listing, km: Decimal) -> bool:
    # The alert is about fit, so the buyer's SPCB status (a warning, not points) doesn't matter here.
    result = score_listing(requirement, listing, km, buyer_spcb_authorised=True)
    return isinstance(result, Scored) and result.score >= ALERT_MIN_SCORE


def alert_buyers(db: Session, listing: Listing) -> int:
    """When a listing is active, alert buyers whose open requirements it matches with score ≥ 60. Returns alerts created."""
    if listing.status != ListingStatus.active:
        return 0
    created = 0
    for requirement, km in _open_requirements_near(db, listing):
        if _strong(requirement, listing, km):
            created += _add_alerts(db, _users(db, requirement.facility.company_id, UserRole.buyer), listing.id, requirement.id)
    db.commit()
    return created


def alert_suppliers(db: Session, requirement: Requirement) -> int:
    """When a requirement is open, alert suppliers whose active listings within 150 km match it with score ≥ 60
    (the same nearby demand they see under "Nearby Buyers"). Returns alerts created."""
    if requirement.status != RequirementStatus.open:
        return 0
    here = _location_of(requirement.facility_id)
    radius_m = min(float(requirement.max_distance_km), NEARBY_KM) * 1000
    rows = db.execute(
        select(Listing, (func.ST_Distance(Facility.location, here) / 1000).label("km"))
        .join(Listing.facility)
        .where(
            Listing.status == ListingStatus.active,
            Facility.location.is_not(None),
            Facility.company_id != requirement.facility.company_id,
            func.ST_DWithin(Facility.location, here, radius_m),
        )
        .options(selectinload(Listing.material), selectinload(Listing.facility).selectinload(Facility.company))
    ).all()
    created = 0
    for listing, distance in rows:
        if _strong(requirement, listing, Decimal(str(distance)).quantize(Decimal("0.1"))):
            created += _add_alerts(db, _users(db, listing.facility.company_id, UserRole.supplier), listing.id, requirement.id)
    db.commit()
    return created


# --- Supplier: nearby buyers (matching in reverse) ------------------------------


def find_buyers(db: Session, user: User, disposal_cost: Decimal | None = None) -> NearbyBuyersOut:
    """Open requirements within 150 km (and within each buyer's own maximum distance) that the supplier's active
    listings match. Each requirement appears once, with the supplier's best-scoring listing for it.

    `disposal_cost` is the supplier's own ₹/t to dispose of the by-product today (optional); when given, each
    result carries the disposal cost avoided per month.
    """
    company = own_company_id(user)
    listings = list(
        db.scalars(
            select(Listing)
            .join(Listing.facility)
            .where(Facility.company_id == company, Listing.status == ListingStatus.active, Facility.location.is_not(None))
            .options(selectinload(Listing.material), selectinload(Listing.facility).selectinload(Facility.company))
            .order_by(Listing.id)
        )
    )

    best: dict[int, tuple[Requirement, Listing, Decimal, Scored]] = {}
    for listing in listings:
        for requirement, km in _open_requirements_near(db, listing, NEARBY_KM):
            spcb = requirement.facility.company.spcb_authorised
            result = score_listing(requirement, listing, km, spcb, audience="supplier")
            if not isinstance(result, Scored):
                continue
            current = best.get(requirement.id)
            if current is None or (result.score, -km) > (current[3].score, -current[2]):
                best[requirement.id] = (requirement, listing, km, result)
    ranked = sorted(best.values(), key=lambda row: (-row[3].score, row[2], row[0].id))[:TOP_N]

    enquiries = dict(
        db.execute(
            select(Enquiry.requirement_id, Enquiry.id).where(
                Enquiry.supplier_company_id == company, Enquiry.requirement_id.in_([r.id for r, *_ in ranked])
            )
        ).all()
    ) if ranked else {}

    facilities = {listing.facility.id: listing.facility for listing in listings}
    buyers = [
        NearbyBuyer(
            requirement_id=requirement.id,
            company_id=requirement.facility.company_id,
            company_name=requirement.facility.company.name,
            city=requirement.facility.city or requirement.facility.company.city,
            location=GeoPoint.model_validate(GeoPoint.from_db(requirement.facility.location)),
            material_wanted=requirement.material_name or (requirement.material.name if requirement.material else None),
            category=requirement.category,
            quantity_tonnes_per_month=requirement.quantity_tonnes_per_month,
            max_price_per_tonne=requirement.max_price_per_tonne,
            max_distance_km=requirement.max_distance_km,
            spcb_authorised=requirement.facility.company.spcb_authorised,
            trust_score=requirement.facility.company.trust_score,
            listing_id=listing.id,
            listing_title=listing.title,
            score=result.score,
            breakdown=result.breakdown,
            spec_fit=result.spec_fit,
            reasons=result.reasons,
            straight_line_km=km,
            enquiry_id=enquiries.get(requirement.id),
            disposal_avoided=cost.disposal_avoided(
                disposal_cost, cost.tonnes_taken(listing.quantity_tonnes_per_month, requirement.quantity_tonnes_per_month)
            ),
        )
        for requirement, listing, km, result in ranked
    ]
    return NearbyBuyersOut(
        radius_km=NEARBY_KM,
        facilities=[
            NearbyFacility(id=f.id, name=f.name, location=GeoPoint.model_validate(GeoPoint.from_db(f.location)))
            for f in facilities.values()
        ],
        active_listings=len(listings),
        disposal_cost_per_tonne=disposal_cost,
        buyers=buyers,
    )

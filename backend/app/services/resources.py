"""What a buyer has around them (P18).

- Local resources: by-products within 50 km of one of the buyer's facilities, grouped by category, with
  total tonnes/month and the average delivered cost per tonne (road distance from routing.py, cost from cost.py).
- Symbiosis map: the company's own enquiries and deals as supplier → buyer lines. Only the user's own
  company's flows are shown; other companies' deals are never revealed.
"""
from collections import defaultdict
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..models import Deal, Enquiry, EnquiryStatus, Facility, Listing, ListingStatus, Quote, QuoteStatus, Requirement, User
from ..schemas.common import GeoPoint
from ..schemas.matching import Route
from ..schemas.resources import Flow, FlowsOut, FlowTotals, LocalResourcesOut, ResourceGroup, Stage, TonnesBasis
from . import cost, routing
from .errors import ServiceError
from .facilities import company_id, own_facility

LOCAL_KM = 50
MAX_LISTINGS = 100  # nearest first; one OSRM table request
RUPEES = Decimal("0.01")

STAGES: dict[EnquiryStatus, Stage] = {
    EnquiryStatus.enquiry: "discussion",
    EnquiryStatus.quote: "discussion",
    EnquiryStatus.sample_test: "discussion",
    EnquiryStatus.terms_agreed: "agreed",
    EnquiryStatus.delivered: "delivered",
}


def group_resources(rows: list[tuple[Listing, Route]], rate: Decimal) -> list[ResourceGroup]:
    """Group listings by material category. Totals use only the quantities and prices that were given."""
    by_category: dict[str, list[tuple[Listing, Route]]] = defaultdict(list)
    for listing, route in rows:
        by_category[listing.material.category.strip()].append((listing, route))
    groups = []
    for category, items in by_category.items():
        quantities = [l.quantity_tonnes_per_month for l, _ in items if l.quantity_tonnes_per_month is not None]
        delivered = [
            d for l, r in items if (d := cost.delivered_per_tonne(l.price_per_tonne, cost.freight_per_tonne(r.road_km, rate))) is not None
        ]
        groups.append(
            ResourceGroup(
                category=category,
                materials=sorted({l.material.name for l, _ in items}),
                listings=len(items),
                unclaimed_public=sum(l.status == ListingStatus.unclaimed_public for l, _ in items),
                total_tonnes_per_month=sum(quantities, Decimal(0)),
                quantity_not_provided=len(items) - len(quantities),
                avg_delivered_per_tonne=(sum(delivered, Decimal(0)) / len(delivered)).quantize(RUPEES) if delivered else None,
                priced_listings=len(delivered),
                nearest_road_km=min(r.road_km for _, r in items),
                road_km_estimated=any(r.estimated for _, r in items),
            )
        )
    return sorted(groups, key=lambda g: (-g.total_tonnes_per_month, g.category))


def local_resources(db: Session, user: User, facility_id: int) -> LocalResourcesOut:
    facility = own_facility(db, user, facility_id)
    here = GeoPoint.from_db(facility.location)
    if here is None:
        raise ServiceError(422, "Add a map location to this facility to see local resources.")
    location = select(Facility.location).where(Facility.id == facility.id).scalar_subquery()
    km = (func.ST_Distance(Facility.location, location) / 1000).label("km")
    found = db.execute(
        select(Listing, km)
        .join(Listing.facility)
        .where(
            Listing.status.in_((ListingStatus.active, ListingStatus.unclaimed_public)),
            Facility.location.is_not(None),
            Facility.company_id != facility.company_id,
            func.ST_DWithin(Facility.location, location, LOCAL_KM * 1000),
        )
        .options(selectinload(Listing.material), selectinload(Listing.facility))
        .order_by(km, Listing.id)
        .limit(MAX_LISTINGS + 1)
    ).all()
    capped = len(found) > MAX_LISTINGS
    found = found[:MAX_LISTINGS]
    points = [GeoPoint.model_validate(GeoPoint.from_db(l.facility.location)) for l, _ in found]
    routes = routing.road_routes(here, points, [Decimal(str(d)).quantize(Decimal("0.1")) for _, d in found]) if found else []
    rate = cost.freight_rate()
    return LocalResourcesOut(
        facility_id=facility.id,
        facility_name=facility.name,
        radius_km=LOCAL_KM,
        freight_rate_per_tonne_km=rate,
        groups=group_resources([(l, r) for (l, _), r in zip(found, routes, strict=True)], rate),
        listings_considered=len(found),
        capped=capped,
    )


# --- Symbiosis map --------------------------------------------------------------


def flow_tonnes(deal: Deal | None, quote: Quote | None) -> tuple[Decimal | None, TonnesBasis | None]:
    """Tonnes for a flow: the deal summary's quantity, else the latest quote's, else unknown."""
    if deal is not None:
        return Decimal(deal.summary["quantity_tonnes"]), "deal"
    if quote is not None:
        return quote.quantity_tonnes, "quote"
    return None, None


def my_flows(db: Session, user: User) -> FlowsOut:
    """The company's enquiries and deals (cancelled ones left out), as supplier → buyer lines."""
    mine = company_id(user)
    enquiries = list(
        db.scalars(
            select(Enquiry)
            .where(or_(Enquiry.buyer_company_id == mine, Enquiry.supplier_company_id == mine), Enquiry.status != EnquiryStatus.cancelled)
            .options(
                selectinload(Enquiry.listing).selectinload(Listing.material),
                selectinload(Enquiry.listing).selectinload(Listing.facility),
                selectinload(Enquiry.requirement).selectinload(Requirement.facility),
                selectinload(Enquiry.buyer_company),
                selectinload(Enquiry.supplier_company),
            )
            .order_by(Enquiry.id)
        )
    )
    ids = [e.id for e in enquiries]
    deals = {d.enquiry_id: d for d in db.scalars(select(Deal).where(Deal.enquiry_id.in_(ids)))} if ids else {}
    quotes: dict[int, Quote] = {}
    if ids:
        for q in db.scalars(select(Quote).where(Quote.enquiry_id.in_(ids), Quote.status != QuoteStatus.rejected).order_by(Quote.id)):
            quotes[q.enquiry_id] = q  # the latest one wins

    flows: list[Flow] = []
    hidden = 0
    totals = {"discussion": Decimal(0), "agreed": Decimal(0), "delivered": Decimal(0)}
    without_quantity = 0
    for e in enquiries:
        source = GeoPoint.from_db(e.listing.facility.location)
        target = GeoPoint.from_db(e.requirement.facility.location) if e.requirement else None
        if source is None or target is None:
            hidden += 1
            continue
        stage = STAGES[e.status]
        tonnes, basis = flow_tonnes(deals.get(e.id), quotes.get(e.id))
        if tonnes is None:
            without_quantity += 1
        else:
            totals[stage] += tonnes
        flows.append(
            Flow(
                enquiry_id=e.id,
                status=e.status,
                stage=stage,
                material_name=e.listing.material.name,
                supplier_name=e.supplier_company.name,
                buyer_name=e.buyer_company.name,
                supplier_location=source,
                buyer_location=target,
                tonnes=tonnes,
                tonnes_basis=basis,
            )
        )
    return FlowsOut(flows=flows, totals=FlowTotals(**totals, without_quantity=without_quantity), hidden_without_location=hidden)

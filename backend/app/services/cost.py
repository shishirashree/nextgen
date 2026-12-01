"""Delivered cost per tonne, and the optional savings figures. The freight rate is a config value shown in the UI as
an "Assumption". Savings are only worked out from a figure the user typed in themselves; we never guess one."""
from decimal import Decimal

from ..config import get_settings
from ..schemas.matching import Cost, DisposalAvoided, Saving

RUPEES = Decimal("0.01")


def freight_rate() -> Decimal:
    return Decimal(str(get_settings().freight_rate_per_tonne_km))


def freight_per_tonne(road_km: Decimal, rate: Decimal) -> Decimal:
    return (road_km * rate).quantize(RUPEES)


def delivered_per_tonne(price_per_tonne: Decimal | None, freight: Decimal) -> Decimal | None:
    """Null when the supplier gave no price ("Price on request"); freight is still shown."""
    return None if price_per_tonne is None else (price_per_tonne + freight).quantize(RUPEES)


def monthly_cost(delivered: Decimal | None, tonnes_per_month: Decimal) -> Decimal | None:
    return None if delivered is None else (delivered * tonnes_per_month).quantize(RUPEES)


def raw_material_saving(current_price: Decimal | None, delivered: Decimal | None, tonnes_per_month: Decimal) -> Saving | None:
    """Buyer: (what they pay per tonne today − delivered cost per tonne) × their tonnes/month.
    Null without their current price or without a supplier price. Negative = this match costs more."""
    if current_price is None or delivered is None:
        return None
    per_tonne = (current_price - delivered).quantize(RUPEES)
    return Saving(per_tonne=per_tonne, per_month=(per_tonne * tonnes_per_month).quantize(RUPEES))


def tonnes_taken(offered: Decimal | None, needed: Decimal) -> Decimal:
    """Tonnes/month that would move: the smaller of supply and need; the buyer's need when supply isn't stated."""
    return needed if offered is None else min(offered, needed)


def disposal_avoided(disposal_cost: Decimal | None, tonnes_per_month: Decimal) -> DisposalAvoided | None:
    """Supplier: their own disposal cost per tonne × the tonnes/month this buyer would take. Null without their figure."""
    if disposal_cost is None:
        return None
    return DisposalAvoided(tonnes_per_month=tonnes_per_month, per_month=(disposal_cost * tonnes_per_month).quantize(RUPEES))


def match_cost(
    price_per_tonne: Decimal | None, road_km: Decimal, rate: Decimal, tonnes_per_month: Decimal, current_price: Decimal | None = None
) -> Cost:
    freight = freight_per_tonne(road_km, rate)
    delivered = delivered_per_tonne(price_per_tonne, freight)
    return Cost(
        price_per_tonne=price_per_tonne,
        freight_per_tonne=freight,
        delivered_per_tonne=delivered,
        monthly_cost=monthly_cost(delivered, tonnes_per_month),
        saving=raw_material_saving(current_price, delivered, tonnes_per_month),
    )

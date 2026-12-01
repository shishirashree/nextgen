"""Delivered cost per tonne. The freight rate is a config value shown in the UI as an "Assumption"."""
from decimal import Decimal

from ..config import get_settings
from ..schemas.matching import Cost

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


def match_cost(price_per_tonne: Decimal | None, road_km: Decimal, rate: Decimal, tonnes_per_month: Decimal) -> Cost:
    freight = freight_per_tonne(road_km, rate)
    delivered = delivered_per_tonne(price_per_tonne, freight)
    return Cost(
        price_per_tonne=price_per_tonne,
        freight_per_tonne=freight,
        delivered_per_tonne=delivered,
        monthly_cost=monthly_cost(delivered, tonnes_per_month),
    )

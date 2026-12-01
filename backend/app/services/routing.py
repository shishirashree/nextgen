"""Road distance and travel time from OSRM.

- /table: one buyer to N suppliers. If OSRM fails or times out, the distance falls back to straight
  line × 1.3 and is flagged as estimated. No travel time is given for an estimate: we don't guess a speed.
- /trip: one truck collecting from several suppliers and ending at the buyer. There is no fallback:
  if OSRM fails, the shared-truck estimate is simply not shown.
"""
import json
import logging
import urllib.request
from decimal import Decimal

from ..config import get_settings
from ..schemas.common import GeoPoint
from ..schemas.matching import Route, Trip

log = logging.getLogger(__name__)

TIMEOUT_SECONDS = 8
FALLBACK_FACTOR = Decimal("1.3")
CACHE_LIMIT = 10_000

CoordKey = tuple[float, float, float, float]
_cache: dict[CoordKey, Route] = {}


def _key(a: GeoPoint, b: GeoPoint) -> CoordKey:
    return (round(a.lat, 5), round(a.lng, 5), round(b.lat, 5), round(b.lng, 5))


def _fetch_table(origin: GeoPoint, destinations: list[GeoPoint]) -> dict:
    coords = ";".join(f"{p.lng:.6f},{p.lat:.6f}" for p in [origin, *destinations])
    url = f"{get_settings().osrm_url.rstrip('/')}/table/v1/driving/{coords}?sources=0&annotations=distance,duration"
    request = urllib.request.Request(url, headers={"User-Agent": "SymbioMatch/1.0"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return json.load(response)


def estimated_route(straight_line_km: Decimal) -> Route:
    return Route(road_km=(straight_line_km * FALLBACK_FACTOR).quantize(Decimal("0.1")), duration_hours=None, estimated=True)


def road_routes(origin: GeoPoint, destinations: list[GeoPoint], straight_line_km: list[Decimal]) -> list[Route]:
    """One route per destination, in order. Cached in memory by coordinate pair (real OSRM results only)."""
    routes: list[Route | None] = [_cache.get(_key(origin, d)) for d in destinations]
    missing = [i for i, r in enumerate(routes) if r is None]
    if missing:
        try:
            data = _fetch_table(origin, [destinations[i] for i in missing])
            if data.get("code") != "Ok":
                raise ValueError(data.get("message") or data.get("code"))
            distances, durations = data["distances"][0], data["durations"][0]
            if len(_cache) > CACHE_LIMIT:
                _cache.clear()
            for j, i in enumerate(missing, start=1):
                metres, seconds = distances[j], durations[j]
                if metres is None or seconds is None:
                    continue  # OSRM found no road; this one falls back below
                route = Route(
                    road_km=Decimal(str(metres / 1000)).quantize(Decimal("0.1")),
                    duration_hours=Decimal(str(seconds / 3600)).quantize(Decimal("0.01")),
                    estimated=False,
                )
                _cache[_key(origin, destinations[i])] = route
                routes[i] = route
        except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
            log.warning("Routing unavailable, using straight line × %s: %s", FALLBACK_FACTOR, e)
    return [r if r is not None else estimated_route(straight_line_km[i]) for i, r in enumerate(routes)]


def _fetch_trip(points: list[GeoPoint]) -> dict:
    coords = ";".join(f"{p.lng:.6f},{p.lat:.6f}" for p in points)
    url = (
        f"{get_settings().osrm_url.rstrip('/')}/trip/v1/driving/{coords}"
        "?source=first&destination=last&roundtrip=false&overview=full&geometries=geojson"
    )
    request = urllib.request.Request(url, headers={"User-Agent": "SymbioMatch/1.0"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return json.load(response)


def parse_trip(data: dict, n: int) -> Trip:
    """OSRM /trip reply → visiting order of the n input points, distance, time and route line.
    `waypoints[i].waypoint_index` is where input point i comes in the trip."""
    if data.get("code") != "Ok":
        raise ValueError(data.get("message") or data.get("code"))
    waypoints, trip = data["waypoints"], data["trips"][0]
    if len(waypoints) != n or any(w["trips_index"] != 0 for w in waypoints):
        raise ValueError("OSRM split the pickups into more than one trip")
    order = sorted(range(n), key=lambda i: waypoints[i]["waypoint_index"])
    if order[0] != 0 or order[-1] != n - 1:
        raise ValueError("OSRM did not keep the first pickup first and the buyer last")
    return Trip(
        order=order,
        road_km=Decimal(str(trip["distance"] / 1000)).quantize(Decimal("0.1")),
        duration_hours=Decimal(str(trip["duration"] / 3600)).quantize(Decimal("0.01")),
        geometry=[(float(lng), float(lat)) for lng, lat in trip["geometry"]["coordinates"]],
    )


def shared_trip(pickups: list[GeoPoint], destination: GeoPoint) -> Trip | None:
    """Best pickup order for one truck: first pickup fixed, buyer last. None if OSRM is unavailable."""
    try:
        return parse_trip(_fetch_trip([*pickups, destination]), len(pickups) + 1)
    except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
        log.warning("Shared-truck routing unavailable: %s", e)
        return None

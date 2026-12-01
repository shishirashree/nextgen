"""Road routing via OSRM. Never falls back to straight-line distance: if OSRM fails the caller gets
an explicit `unavailable` status and no distance."""
from __future__ import annotations

import asyncio
import time

import httpx

from .config import get_settings

_cache: dict[tuple, tuple[float, dict]] = {}
_CACHE_TTL = 6 * 3600


def _key(a: tuple[float, float], b: tuple[float, float]) -> tuple:
    return tuple(round(x, 5) for x in (*a, *b))


async def road_route(
    client: httpx.AsyncClient, origin: tuple[float, float], dest: tuple[float, float], geometry: bool = True
) -> dict:
    """origin/dest are (lat, lng). Returns {status, distance_km, duration_min, geometry, source}."""
    k = _key(origin, dest)
    hit = _cache.get(k)
    if hit and time.time() - hit[0] < _CACHE_TTL and (hit[1].get("geometry") or not geometry):
        return {**hit[1], "cached": True}

    s = get_settings()
    url = (
        f"{s.osrm_base_url.rstrip('/')}/route/v1/driving/"
        f"{origin[1]},{origin[0]};{dest[1]},{dest[0]}"
    )
    params = {"overview": "full" if geometry else "false", "geometries": "geojson", "alternatives": "false"}
    try:
        r = await client.get(url, params=params, timeout=s.osrm_timeout_seconds)
        r.raise_for_status()
        data = r.json()
        if data.get("code") != "Ok" or not data.get("routes"):
            return {"status": "unavailable", "reason": f"OSRM returned {data.get('code', 'no route')}"}
        route = data["routes"][0]
        result = {
            "status": "ok",
            "distance_km": round(route["distance"] / 1000, 2),
            "duration_min": round(route["duration"] / 60, 1),
            "geometry": route.get("geometry") if geometry else None,
            "source": "OSRM",
        }
        _cache[k] = (time.time(), result)
        return result
    except (httpx.HTTPError, ValueError) as exc:
        return {"status": "unavailable", "reason": f"Routing service unreachable ({type(exc).__name__})"}


async def road_routes(origin: tuple[float, float], dests: list[tuple[float, float]], geometry: bool) -> list[dict]:
    async with httpx.AsyncClient(headers={"User-Agent": "SymbioMatch-prototype/0.1"}) as client:
        sem = asyncio.Semaphore(4)  # be polite to the public OSRM demo server

        async def one(d):
            async with sem:
                return await road_route(client, origin, d, geometry)

        return await asyncio.gather(*(one(d) for d in dests))

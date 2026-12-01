"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Meta, RouteResult } from "./types";

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);

  const load = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}

let metaCache: Meta | null = null;
export function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(metaCache);
  useEffect(() => {
    if (metaCache) return;
    api<Meta>("/meta").then((m) => {
      metaCache = m;
      setMeta(m);
    }).catch(() => {});
  }, []);
  return meta;
}

export function useFreightRate() {
  const [rate, setRateState] = useState<number | null>(null);
  const [isDefault, setIsDefault] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api<{ rate_per_tonne_km: number; is_default: boolean }>("/freight")
      .then((r) => {
        setRateState(r.rate_per_tonne_km);
        setIsDefault(r.is_default);
      })
      .catch(() => setRateState(5));
  }, []);

  // Update locally right away; persist to the API debounced.
  const setRate = (v: number) => {
    setRateState(v);
    setIsDefault(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api("/freight", { method: "PUT", json: { rate_per_tonne_km: v } }).catch(() => {});
    }, 600);
  };
  return { rate, setRate, isDefault };
}

/** Fetch OSRM road routes for a set of destinations from one origin. */
export function useRoutes(
  origin: { lat: number; lng: number } | null,
  dests: { id: number; lat: number; lng: number }[],
  geometry = false,
) {
  const [routes, setRoutes] = useState<Record<string, RouteResult>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = origin ? `${origin.lat},${origin.lng}|${dests.map((d) => `${d.id}:${d.lat},${d.lng}`).join(";")}` : "";

  const load = useCallback(async () => {
    if (!origin || dests.length === 0) {
      setRoutes({});
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api<RouteResult[]>("/routes", {
        method: "POST",
        json: { origin, destinations: dests, geometry },
      });
      setRoutes(Object.fromEntries(res.map((r) => [String(r.id), r])));
    } catch (e) {
      setError((e as Error).message);
      setRoutes({});
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, geometry]);

  useEffect(() => {
    load();
  }, [load]);

  return { routes, loading, error, reload: load };
}

const COMPARE_KEY = "sm_compare";
export interface CompareState {
  reqId: number | null;
  ids: number[];
}

export function readCompare(): CompareState {
  try {
    const raw = localStorage.getItem(COMPARE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { reqId: null, ids: [] };
}

export function writeCompare(s: CompareState) {
  try {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event("sm-compare"));
  } catch {
    /* ignore */
  }
}

export function useCompare() {
  const [state, setState] = useState<CompareState>({ reqId: null, ids: [] });
  useEffect(() => {
    setState(readCompare());
    const h = () => setState(readCompare());
    window.addEventListener("sm-compare", h);
    return () => window.removeEventListener("sm-compare", h);
  }, []);
  const toggle = (reqId: number | null, id: number) => {
    const cur = readCompare();
    const base = cur.reqId === reqId ? cur.ids : [];
    const ids = base.includes(id) ? base.filter((x) => x !== id) : [...base, id].slice(-4);
    writeCompare({ reqId, ids });
  };
  const set = (reqId: number | null, ids: number[]) => writeCompare({ reqId, ids });
  return { ...state, toggle, set };
}

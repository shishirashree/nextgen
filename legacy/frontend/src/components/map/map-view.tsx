"use client";

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";

export type MarkerKind = "buyer" | "supplier" | "facility" | "excluded";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind: MarkerKind;
  title: string;
  subtitle?: string;
  selected?: boolean;
  badge?: string;
}

// Serve the worker from /public (copied by scripts/copy-maplibre-worker.mjs).
if (typeof window !== "undefined") {
  maplibregl.setWorkerUrl(`${window.location.origin}/maplibre/maplibre-gl-worker.mjs`);
}

const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#eef2ef" } },
    { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.55, "raster-contrast": -0.05, "raster-brightness-min": 0.08 } },
  ],
};

function circlePolygon(lat: number, lng: number, radiusKm: number, steps = 96): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const R = 6371;
  const d = radiusKm / R;
  const φ1 = (lat * Math.PI) / 180;
  const λ1 = (lng * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const θ = (i / steps) * 2 * Math.PI;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    coords.push([(λ2 * 180) / Math.PI, (φ2 * 180) / Math.PI]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } };
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function markerEl(m: MapMarker) {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", m.title);
  const colors: Record<MarkerKind, string> = {
    buyer: "#123C32",
    supplier: "#16A36A",
    facility: "#5b6763",
    excluded: "#a8b3ae",
  };
  const size = m.kind === "buyer" ? 34 : m.selected ? 34 : 26;
  const ring = m.selected ? "box-shadow:0 0 0 5px rgba(22,163,106,.28);" : "box-shadow:0 2px 6px rgba(18,60,50,.35);";
  const inner =
    m.kind === "buyer"
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/></svg>'
      : m.badge
        ? `<span style="font:700 10px/1 Inter,sans-serif;color:white">${m.badge}</span>`
        : '<span style="width:7px;height:7px;border-radius:9px;background:white;display:block"></span>';
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:999px;background:${colors[m.kind]};border:2.5px solid white;display:grid;place-items:center;cursor:pointer;${ring}transition:transform .15s;`;
  el.innerHTML = inner;
  el.onmouseenter = () => (el.style.transform = "scale(1.12)");
  el.onmouseleave = () => (el.style.transform = "scale(1)");
  return el;
}

export function MapView({
  markers,
  route,
  radius,
  onMarkerClick,
  className,
  fitKey,
}: {
  markers: MapMarker[];
  route?: GeoJSON.LineString | null;
  radius?: { lat: number; lng: number; km: number } | null;
  onMarkerClick?: (id: string) => void;
  className?: string;
  /** change this value to re-fit bounds to all markers */
  fitKey?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markerRefs = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const clickRef = useRef(onMarkerClick);
  clickRef.current = onMarkerClick;

  useEffect(() => {
    if (!container.current) return;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: OSM_STYLE,
        center: [77.1, 12.9],
        zoom: 8,
        attributionControl: { compact: true },
      });
    } catch {
      setFailed(true);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    map.on("load", () => {
      map.addSource("radius", { type: "geojson", data: EMPTY });
      map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#16A36A", "fill-opacity": 0.06 } });
      map.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": "#16A36A", "line-width": 1.5, "line-dasharray": [3, 3], "line-opacity": 0.6 } });
      map.addSource("route", { type: "geojson", data: EMPTY });
      map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 8 } });
      map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#123C32", "line-width": 4.5 } });
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRefs.current.forEach((m) => m.remove());
    markerRefs.current = [...markers]
      .sort((a, b) => Number(!!a.selected) - Number(!!b.selected) || (a.kind === "buyer" ? 1 : 0) - (b.kind === "buyer" ? 1 : 0))
      .map((m) => {
        const el = markerEl(m);
        el.title = m.subtitle ? `${m.title} — ${m.subtitle}` : m.title;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          clickRef.current?.(m.id);
        });
        return new maplibregl.Marker({ element: el }).setLngLat([m.lng, m.lat]).addTo(map);
      });
  }, [markers]);

  // fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map || markers.length === 0) return;
    const b = new maplibregl.LngLatBounds();
    markers.forEach((m) => b.extend([m.lng, m.lat]));
    if (radius) {
      const c = circlePolygon(radius.lat, radius.lng, radius.km, 24);
      c.geometry.coordinates[0].forEach((p) => b.extend(p as [number, number]));
    }
    map.fitBounds(b, { padding: 60, maxZoom: 12, duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, ready]);

  // route + radius layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("route") as GeoJSONSource).setData(
      route ? { type: "Feature", properties: {}, geometry: route } : EMPTY,
    );
    if (route && route.coordinates.length > 1) {
      const b = new maplibregl.LngLatBounds();
      route.coordinates.forEach((c) => b.extend(c as [number, number]));
      map.fitBounds(b, { padding: 80, maxZoom: 12, duration: 700 });
    }
  }, [route, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("radius") as GeoJSONSource).setData(radius ? circlePolygon(radius.lat, radius.lng, radius.km) : EMPTY);
  }, [radius, ready]);

  if (failed) {
    return (
      <div className={`grid place-items-center bg-mist text-sm text-ink-muted ${className ?? ""}`}>
        The interactive map could not be initialised in this browser (WebGL unavailable).
      </div>
    );
  }
  return <div ref={container} className={className} />;
}

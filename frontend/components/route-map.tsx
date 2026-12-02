"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { followSize, labelMarker, OSM_STYLE } from "@/components/map-picker";
import type { GeoPoint } from "@/lib/types";

const STOP = "flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-brand-600 text-xs font-semibold text-white shadow";

/** One truck route: numbered pickups in order, the buyer as a dark pin, and the road line from OSRM. */
export function RouteMap({ line, stops, buyer }: { line: [number, number][]; stops: { location: GeoPoint; label: string }[]; buyer: GeoPoint }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: box.current, style: OSM_STYLE, center: [buyer.lng, buyer.lat], zoom: 9 });
    } catch {
      setFailed(true);
      return;
    }
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const bounds = new maplibregl.LngLatBounds([buyer.lng, buyer.lat], [buyer.lng, buyer.lat]);
    line.forEach((p) => bounds.extend(p));
    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } } });
      m.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#17653f", "line-width": 4, "line-opacity": 0.85 } });
    });
    stops.forEach((s, i) => {
      const el = document.createElement("div");
      el.className = STOP;
      el.textContent = String(i + 1);
      labelMarker(new maplibregl.Marker({ element: el }), `Pickup ${i + 1}: ${s.label}`).setLngLat([s.location.lng, s.location.lat]).setPopup(new maplibregl.Popup({ offset: 16 }).setText(`${i + 1}. ${s.label}`)).addTo(m);
      bounds.extend([s.location.lng, s.location.lat]);
    });
    labelMarker(new maplibregl.Marker({ color: "#111827" }), "Your facility").setLngLat([buyer.lng, buyer.lat]).setPopup(new maplibregl.Popup({ offset: 24 }).setText("Your facility")).addTo(m);
    m.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 0 });
    const unfollow = followSize(m, box.current);
    return () => {
      unfollow();
      m.remove();
    };
  }, [line, stops, buyer]);

  if (failed) return <p className="rounded-card border border-hazard-100 bg-hazard-50 p-3 text-sm text-hazard-700">The map could not load in this browser.</p>;
  return <div ref={box} role="region" className="h-72 w-full overflow-hidden rounded-card border border-slate-200" aria-label="Map of the shared truck route" />;
}

"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { followSize, OSM_STYLE } from "@/components/map-picker";
import type { Flow, FlowStage } from "@/lib/types";

export const STAGE_COLORS: Record<FlowStage, string> = {
  discussion: "#d97706", // amber
  agreed: "#2563eb", // blue
  delivered: "#17653f", // emerald
};

/** Supplier → buyer lines coloured by stage. Supplier ends are hollow circles, buyer ends are solid. */
export function FlowMap({ flows, activeId, onPick }: { flows: Flow[]; activeId: number | null; onPick: (enquiryId: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!box.current || flows.length === 0) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: box.current, style: OSM_STYLE, center: [flows[0].buyer_location.lng, flows[0].buyer_location.lat], zoom: 8 });
    } catch {
      setFailed(true);
      return;
    }
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const bounds = new maplibregl.LngLatBounds();
    const lines: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: flows.map((f) => {
        bounds.extend([f.supplier_location.lng, f.supplier_location.lat]);
        bounds.extend([f.buyer_location.lng, f.buyer_location.lat]);
        return {
          type: "Feature",
          properties: { id: f.enquiry_id, color: STAGE_COLORS[f.stage] },
          geometry: {
            type: "LineString",
            coordinates: [
              [f.supplier_location.lng, f.supplier_location.lat],
              [f.buyer_location.lng, f.buyer_location.lat],
            ],
          },
        };
      }),
    };
    const ends: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: flows.flatMap((f) => [
        { type: "Feature", properties: { color: STAGE_COLORS[f.stage], supplier: 1 }, geometry: { type: "Point", coordinates: [f.supplier_location.lng, f.supplier_location.lat] } },
        { type: "Feature", properties: { color: STAGE_COLORS[f.stage], supplier: 0 }, geometry: { type: "Point", coordinates: [f.buyer_location.lng, f.buyer_location.lat] } },
      ]),
    };
    m.on("load", () => {
      m.addSource("flows", { type: "geojson", data: lines });
      m.addLayer({ id: "flows", type: "line", source: "flows", paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.85 } });
      m.addLayer({
        id: "flows-active",
        type: "line",
        source: "flows",
        filter: ["==", ["get", "id"], -1],
        paint: { "line-color": "#111827", "line-width": 7, "line-opacity": 0.35 },
      });
      m.addSource("ends", { type: "geojson", data: ends });
      m.addLayer({
        id: "ends",
        type: "circle",
        source: "ends",
        paint: {
          "circle-radius": 6,
          "circle-color": ["case", ["==", ["get", "supplier"], 1], "#ffffff", ["get", "color"]],
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 3,
        },
      });
      m.on("click", "flows", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === "number") onPickRef.current(id);
      });
      m.on("mouseenter", "flows", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "flows", () => (m.getCanvas().style.cursor = ""));
    });
    m.fitBounds(bounds, { padding: 60, maxZoom: 11, duration: 0 });
    map.current = m;
    const unfollow = followSize(m, box.current);
    return () => {
      unfollow();
      m.remove();
      map.current = null;
    };
  }, [flows]);

  useEffect(() => {
    const m = map.current;
    if (m && m.getLayer("flows-active")) m.setFilter("flows-active", ["==", ["get", "id"], activeId ?? -1]);
  }, [activeId]);

  if (failed) return <p className="rounded-card border border-hazard-100 bg-hazard-50 p-3 text-sm text-hazard-700">The map could not load in this browser. The list shows every flow.</p>;
  return <div ref={box} role="region" className="h-full min-h-96 w-full overflow-hidden rounded-card border border-slate-200" aria-label="Map of your material flows" />;
}

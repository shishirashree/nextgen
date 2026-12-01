"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { GeoPoint } from "@/lib/types";

export const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

// Centred between Mysuru and Bengaluru.
const START: [number, number] = [77.0, 12.65];

export function MapPicker({ value, onChange }: { value: GeoPoint | null; onChange: (p: GeoPoint) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: box.current, style: OSM_STYLE, center: START, zoom: 8 });
    } catch {
      setFailed(true);
      return;
    }
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("click", (e) => {
      onChangeRef.current({ lat: +e.lngLat.lat.toFixed(6), lng: +e.lngLat.lng.toFixed(6) });
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = new maplibregl.Marker({ color: "#059669" }).setLngLat([value.lng, value.lat]).addTo(m);
    } else {
      marker.current.setLngLat([value.lng, value.lat]);
    }
  }, [value]);

  if (failed) {
    return <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">The map could not load in this browser. Enter latitude and longitude below instead.</p>;
  }
  return <div ref={box} className="h-72 w-full overflow-hidden rounded-md border border-gray-300" aria-label="Map: click to place your facility" />;
}

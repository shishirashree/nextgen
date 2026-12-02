"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { AddressSearch } from "@/components/address-search";
import type { GeoPoint } from "@/lib/types";

/** Keep the map canvas the size of its box when the layout around it changes (MapLibre only watches the window).
 *  Returns the cleanup. */
export function followSize(m: maplibregl.Map, el: HTMLElement): () => void {
  const watcher = new ResizeObserver(() => m.resize());
  watcher.observe(el);
  return () => watcher.disconnect();
}

/** MapLibre markers get a tab stop and a label but no role; give them one so screen readers announce the label. */
export function labelMarker(marker: maplibregl.Marker, label: string): maplibregl.Marker {
  const el = marker.getElement();
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
  return marker;
}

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
    const unfollow = followSize(m, box.current);
    return () => {
      unfollow();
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
      const pin = labelMarker(new maplibregl.Marker({ color: "#17653f", draggable: true }), "Your facility pin (drag to move)");
      pin.on("dragend", () => {
        const at = pin.getLngLat();
        onChangeRef.current({ lat: +at.lat.toFixed(6), lng: +at.lng.toFixed(6) });
      });
      marker.current = pin.setLngLat([value.lng, value.lat]).addTo(m);
    } else {
      marker.current.setLngLat([value.lng, value.lat]);
    }
  }, [value]);

  const pickAddress = (p: GeoPoint) => {
    onChangeRef.current(p);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: 15 });
  };

  return (
    <div>
      <AddressSearch onPick={pickAddress} />
      {failed ? (
        <p className="rounded-card border border-hazard-100 bg-hazard-50 p-3 text-sm text-hazard-700">The map could not load in this browser. Enter latitude and longitude below instead.</p>
      ) : (
        <div ref={box} role="region" className="h-72 w-full overflow-hidden rounded-card border border-slate-300" aria-label="Map: click to place your facility, or drag the pin" />
      )}
    </div>
  );
}

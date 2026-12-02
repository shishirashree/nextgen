"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { followSize, labelMarker, OSM_STYLE } from "@/components/map-picker";
import type { GeoPoint } from "@/lib/types";

const PIN = "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white shadow";

function pinClass(active: boolean): string {
  return `${PIN} ${active ? "bg-brand-700 ring-4 ring-brand-300" : "bg-brand-500"}`;
}

export interface HomePin {
  location: GeoPoint;
  label: string;
}

export interface NumberedPin {
  id: number;
  location: GeoPoint;
  label: string;
}

/** Dark pins for your own facilities plus one numbered pin per result (in list order). Clicking a pin picks that result.
 *  Pass memoised arrays: the map is rebuilt when they change. */
export function PinMap({
  homes,
  pins,
  activeId,
  onPick,
  label,
}: {
  homes: HomePin[];
  pins: NumberedPin[];
  activeId: number | null;
  onPick: (id: number) => void;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const els = useRef<Map<number, HTMLElement>>(new Map());
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!box.current || homes.length === 0) return;
    const start = homes[0].location;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: box.current, style: OSM_STYLE, center: [start.lng, start.lat], zoom: 9 });
    } catch {
      setFailed(true);
      return;
    }
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const bounds = new maplibregl.LngLatBounds([start.lng, start.lat], [start.lng, start.lat]);
    homes.forEach((h) => {
      labelMarker(new maplibregl.Marker({ color: "#111827" }), h.label)
        .setLngLat([h.location.lng, h.location.lat])
        .setPopup(new maplibregl.Popup({ offset: 24 }).setText(h.label))
        .addTo(m);
      bounds.extend([h.location.lng, h.location.lat]);
    });

    const made = new Map<number, HTMLElement>();
    pins.forEach((p, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = pinClass(false);
      el.textContent = String(i + 1);
      el.setAttribute("aria-label", `${i + 1}. ${p.label}`);
      el.addEventListener("click", () => onPickRef.current(p.id));
      new maplibregl.Marker({ element: el }).setLngLat([p.location.lng, p.location.lat]).addTo(m);
      bounds.extend([p.location.lng, p.location.lat]);
      made.set(p.id, el);
    });
    els.current = made;
    if (pins.length > 0 || homes.length > 1) m.fitBounds(bounds, { padding: 50, maxZoom: 12, duration: 0 });
    const unfollow = followSize(m, box.current);
    return () => {
      unfollow();
      m.remove();
    };
  }, [homes, pins]);

  useEffect(() => {
    els.current.forEach((el, id) => {
      el.className = pinClass(id === activeId);
      el.style.zIndex = id === activeId ? "10" : "";
    });
  }, [activeId, pins]);

  if (failed) {
    return <p className="rounded-card border border-hazard-100 bg-hazard-50 p-3 text-sm text-hazard-700">The map could not load in this browser. The list shows every result.</p>;
  }
  return <div ref={box} role="region" className="h-full min-h-80 w-full overflow-hidden rounded-card border border-slate-200" aria-label={label} />;
}

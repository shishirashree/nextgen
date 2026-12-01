"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { OSM_STYLE } from "@/components/map-picker";
import type { GeoPoint, Match } from "@/lib/types";

const PIN = "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white shadow";

function pinClass(active: boolean): string {
  return `${PIN} ${active ? "bg-emerald-700 ring-4 ring-emerald-300" : "bg-emerald-500"}`;
}

/** Buyer pin plus one numbered pin per match. Clicking a pin picks that match. */
export function MatchMap({
  buyer,
  matches,
  activeId,
  onPick,
}: {
  buyer: GeoPoint;
  matches: Match[];
  activeId: number | null;
  onPick: (listingId: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<Map<number, HTMLElement>>(new Map());
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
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
    new maplibregl.Marker({ color: "#111827" })
      .setLngLat([buyer.lng, buyer.lat])
      .setPopup(new maplibregl.Popup({ offset: 24 }).setText("Your facility"))
      .addTo(m);

    const bounds = new maplibregl.LngLatBounds([buyer.lng, buyer.lat], [buyer.lng, buyer.lat]);
    const made = new Map<number, HTMLElement>();
    matches.forEach((match, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = pinClass(false);
      el.textContent = String(i + 1);
      el.setAttribute("aria-label", `${i + 1}. ${match.company_name}`);
      el.addEventListener("click", () => onPickRef.current(match.listing_id));
      new maplibregl.Marker({ element: el }).setLngLat([match.location.lng, match.location.lat]).addTo(m);
      bounds.extend([match.location.lng, match.location.lat]);
      made.set(match.listing_id, el);
    });
    pins.current = made;
    if (matches.length > 0) m.fitBounds(bounds, { padding: 50, maxZoom: 12, duration: 0 });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, [buyer, matches]);

  useEffect(() => {
    pins.current.forEach((el, id) => {
      el.className = pinClass(id === activeId);
      el.style.zIndex = id === activeId ? "10" : "";
    });
  }, [activeId, matches]);

  if (failed) {
    return <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">The map could not load in this browser. The list shows every match.</p>;
  }
  return <div ref={box} className="h-full min-h-80 w-full overflow-hidden rounded-lg border border-gray-200" aria-label="Map of your facility and matching suppliers" />;
}

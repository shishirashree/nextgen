"use client";

import { MapPin, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { GOOGLE_MAPS_KEY, loadPlaces, onPlacesFailure, searchPlaces, type PlaceSuggestion } from "@/lib/google-places";
import type { GeoPoint } from "@/lib/types";

const MIN_CHARS = 3;
const DEBOUNCE_MS = 250;

/**
 * Address search (Google Places) above the map picker. Picking a result moves the pin; the pin can still be dragged.
 * Hidden when there is no NEXT_PUBLIC_GOOGLE_MAPS_KEY or Google fails to load — the plain pin picker still works.
 * Google loads on first focus, so pages that never use the box make no Google requests.
 */
export function AddressSearch({ onPick }: { onPick: (point: GeoPoint, address: string) => void }) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(!GOOGLE_MAPS_KEY);
  const session = useRef<{ token: object | null }>({ token: null });
  const seq = useRef(0);
  const chosen = useRef<string | null>(null); // the address filled in by a pick: not searched again
  const listId = useId();
  const inputId = useId();

  useEffect(() => onPlacesFailure(() => setUnavailable(true)), []);

  useEffect(() => {
    const query = text.trim();
    if (query.length < MIN_CHARS || query === chosen.current) {
      setResults([]);
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const found = await searchPlaces(query, session.current);
        if (mine !== seq.current) return;
        setResults(found);
        setActive(-1);
        setOpen(true);
      } catch {
        // onPlacesFailure hides the box; nothing else to do.
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  if (unavailable) return null;

  const pick = async (s: PlaceSuggestion) => {
    setOpen(false);
    setBusy(true);
    setNote(null);
    try {
      const { point, address } = await s.resolve();
      chosen.current = address.trim();
      setText(address);
      onPick(point, address);
      setNote("Pin moved to this address. Drag the pin or click the map to correct it.");
    } catch {
      setNote("Could not find that place on the map. Click the map to place the pin instead.");
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && results.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === "ArrowUp" && results.length) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? results.length - 1 : a - 1));
    } else if (e.key === "Enter" && open && active >= 0) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showList = open && text.trim().length >= MIN_CHARS;
  return (
    <div className="relative mb-2">
      <label htmlFor={inputId} className="sr-only">
        Search for your facility address
      </label>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search address or place, e.g. Hebbal Industrial Area, Mysuru"
        value={text}
        onFocus={() => {
          loadPlaces().catch(() => setUnavailable(true));
          if (results.length) setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setText(e.target.value);
          setNote(null);
        }}
        onKeyDown={onKey}
        className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
      />
      {showList && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lift">
          <ul id={listId} role="listbox" aria-label="Address suggestions" className="max-h-64 overflow-y-auto py-1">
            {results.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-sm text-slate-600">
                No matching places. Click the map to place the pin instead.
              </li>
            )}
            {results.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-sm ${i === active ? "bg-brand-50" : ""}`}
              >
                <MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">{s.main}</span>
                  {s.secondary && <span className="block truncate text-xs text-slate-600">{s.secondary}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-slate-100 px-3 py-1.5 text-right text-[11px] text-slate-600">powered by Google</p>
        </div>
      )}
      <p aria-live="polite" className="mt-1 text-xs text-slate-600">
        {busy ? "Finding that place…" : note}
      </p>
    </div>
  );
}

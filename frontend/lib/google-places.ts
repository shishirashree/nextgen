"use client";

import type { GeoPoint } from "./types";

/**
 * Google Places (New) through the Maps JavaScript API, used only for the address search above the map picker.
 * The script loads once, on first use, and only when NEXT_PUBLIC_GOOGLE_MAPS_KEY is set.
 * The map itself stays MapLibre + OpenStreetMap.
 */

export const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

export interface PlaceSuggestion {
  id: string;
  main: string;
  secondary: string;
  /** Resolves the suggestion to a point and a formatted address (a Place Details call). */
  resolve: () => Promise<{ point: GeoPoint; address: string }>;
}

// The few Google types used here, declared locally instead of adding @types/google.maps.
interface GLatLng {
  lat(): number;
  lng(): number;
}
interface GPlace {
  location?: GLatLng | null;
  formattedAddress?: string | null;
  fetchFields(req: { fields: string[] }): Promise<unknown>;
}
interface GPrediction {
  placeId: string;
  text: { text: string };
  mainText?: { text: string } | null;
  secondaryText?: { text: string } | null;
  toPlace(): GPlace;
}
interface GPlacesLibrary {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(req: {
      input: string;
      sessionToken: object;
      includedRegionCodes?: string[];
      locationBias?: { center: { lat: number; lng: number }; radius: number };
    }): Promise<{ suggestions: { placePrediction: GPrediction | null }[] }>;
  };
}
declare global {
  interface Window {
    google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
    gm_authFailure?: () => void;
    __smGooglePlacesReady?: () => void;
  }
}

let loading: Promise<GPlacesLibrary> | null = null;
const failureListeners = new Set<() => void>();
let failed = false;

function fail() {
  failed = true;
  failureListeners.forEach((f) => f());
}

/** Called when Google rejects the key after the script has loaded (wrong key, API not enabled, referrer not allowed). */
export function onPlacesFailure(listener: () => void): () => void {
  if (failed) listener();
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

export function loadPlaces(): Promise<GPlacesLibrary> {
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error("No Google Maps key"));
  if (failed) return Promise.reject(new Error("Google Places is unavailable"));
  if (loading) return loading;
  loading = new Promise<GPlacesLibrary>((resolve, reject) => {
    window.gm_authFailure = () => {
      fail();
      reject(new Error("Google rejected the Maps key"));
    };
    window.__smGooglePlacesReady = () => {
      const importLibrary = window.google?.maps?.importLibrary;
      if (!importLibrary) {
        fail();
        reject(new Error("Google Maps did not load"));
        return;
      }
      importLibrary("places").then(
        (lib) => resolve(lib as GPlacesLibrary),
        () => {
          fail();
          reject(new Error("Google Places did not load"));
        },
      );
    };
    const script = document.createElement("script");
    const params = new URLSearchParams({ key: GOOGLE_MAPS_KEY, v: "weekly", loading: "async", libraries: "places", callback: "__smGooglePlacesReady", region: "IN" });
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.onerror = () => {
      fail();
      reject(new Error("Google Maps script could not load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

// Bias results towards the Mysuru–Bengaluru belt; results elsewhere in India still appear.
const BIAS = { center: { lat: 12.65, lng: 77.0 }, radius: 50000 };

export async function searchPlaces(input: string, session: { token: object | null }): Promise<PlaceSuggestion[]> {
  const lib = await loadPlaces();
  session.token ??= new lib.AutocompleteSessionToken();
  let result;
  try {
    result = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input, sessionToken: session.token, includedRegionCodes: ["in"], locationBias: BIAS });
  } catch (e) {
    fail();
    throw e;
  }
  return result.suggestions.flatMap(({ placePrediction: p }) =>
    p
      ? [
          {
            id: p.placeId,
            main: p.mainText?.text ?? p.text.text,
            secondary: p.secondaryText?.text ?? "",
            resolve: async () => {
              const place = p.toPlace();
              await place.fetchFields({ fields: ["location", "formattedAddress"] });
              session.token = null; // a session ends with the details call
              if (!place.location) throw new Error("This place has no location.");
              return {
                point: { lat: +place.location.lat().toFixed(6), lng: +place.location.lng().toFixed(6) },
                address: place.formattedAddress ?? p.text.text,
              };
            },
          },
        ]
      : [],
  );
}

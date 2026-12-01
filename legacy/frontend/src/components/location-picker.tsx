"use client";

import { LocateFixed } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/form";
import { useMeta } from "@/lib/hooks";

export interface LocationValue {
  name: string;
  lat: number | "";
  lng: number | "";
}

/** Choose a preset town (approximate demo coordinates) or enter custom coordinates. */
export function LocationPicker({
  value,
  onChange,
  label = "Location",
  required,
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
  label?: string;
  required?: boolean;
}) {
  const meta = useMeta();
  const places = meta?.places ?? [];
  const preset = places.find((p) => p.name === value.name && p.lat === value.lat && p.lng === value.lng);

  return (
    <div className="space-y-3">
      <Field label={label} hint="Pick a town in the demo region or enter exact coordinates for your facility.">
        <Select
          value={preset ? preset.name : "__custom"}
          onChange={(e) => {
            const p = places.find((x) => x.name === e.target.value);
            if (p) onChange({ name: p.name, lat: p.lat, lng: p.lng });
            else onChange({ ...value, name: value.name && !preset ? value.name : "" });
          }}
        >
          {places.map((p) => (
            <option key={p.name} value={p.name}>{p.name}</option>
          ))}
          <option value="__custom">Custom location…</option>
        </Select>
      </Field>
      {!preset && (
        <Field label="Location name">
          <Input required={required} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="e.g. KIADB Industrial Area, Vasanthanarasapura" />
        </Field>
      )}
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <Field label="Latitude">
          <Input type="number" step="any" min={-90} max={90} required={required} value={value.lat} onChange={(e) => onChange({ ...value, lat: e.target.value === "" ? "" : Number(e.target.value) })} />
        </Field>
        <Field label="Longitude">
          <Input type="number" step="any" min={-180} max={180} required={required} value={value.lng} onChange={(e) => onChange({ ...value, lng: e.target.value === "" ? "" : Number(e.target.value) })} />
        </Field>
        <button
          type="button"
          title="Use my current location"
          className="grid size-10 place-items-center rounded-xl border border-line bg-white text-ink-muted hover:text-emerald-600"
          onClick={() =>
            navigator.geolocation?.getCurrentPosition((pos) =>
              onChange({ name: value.name || "My location", lat: +pos.coords.latitude.toFixed(5), lng: +pos.coords.longitude.toFixed(5) }),
            )
          }
        >
          <LocateFixed className="size-4" />
        </button>
      </div>
    </div>
  );
}

"use client";

import { inputStyle } from "@/components/listing-form";
import { specKey } from "@/lib/format";
import type { SpecRange } from "@/lib/types";

export interface SpecRow {
  name: string;
  min: string;
  max: string;
  /** e.g. what the uploaded document states for this property. */
  hint?: string;
}

const SUGGESTIONS = ["moisture_pct", "ph", "particle_size", "density", "calorific_value", "SiO2_pct", "Al2O3_pct", "CaO_pct", "Fe2O3_pct", "LOI_pct"];

export function specRows(spec: Record<string, SpecRange>): SpecRow[] {
  return Object.entries(spec).map(([name, r]) => ({ name, min: r.min === null ? "" : String(r.min), max: r.max === null ? "" : String(r.max) }));
}

/** Rows with no bounds are ignored ("not a requirement"). Returns the spec, or an error message. */
export function buildSpec(rows: SpecRow[]): { spec: Record<string, Partial<SpecRange>> } | { error: string } {
  const spec: Record<string, Partial<SpecRange>> = {};
  for (const row of rows) {
    if (row.min.trim() === "" && row.max.trim() === "") continue;
    const key = specKey(row.name);
    if (!key) return { error: "Give each required range a name, for example moisture_pct or SiO2_pct." };
    const min = row.min.trim() === "" ? null : Number(row.min);
    const max = row.max.trim() === "" ? null : Number(row.max);
    if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max))) return { error: `${key}: minimum and maximum must be numbers.` };
    if (min !== null && max !== null && min > max) return { error: `${key}: the minimum cannot be greater than the maximum.` };
    spec[key] = { ...(min !== null && { min }), ...(max !== null && { max }) };
  }
  return { spec };
}

export function SpecEditor({ rows, onChange }: { rows: SpecRow[]; onChange: (rows: SpecRow[]) => void }) {
  const set = (i: number, patch: Partial<SpecRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div>
      <p className="text-sm text-slate-600">Suppliers outside these ranges are left out. Leave both boxes blank if a value doesn’t matter.</p>
      <datalist id="spec-suggestions">
        {SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {rows.map((r, i) => (
        <div key={i} className="mt-2">
          <div className="grid grid-cols-[2fr_1fr_1fr_auto] gap-2">
            <input aria-label="Property or component" list="spec-suggestions" value={r.name} placeholder="e.g. moisture_pct" onChange={(e) => set(i, { name: e.target.value })} className={inputStyle} />
            <input aria-label="Minimum" type="number" step="any" value={r.min} placeholder="min" onChange={(e) => set(i, { min: e.target.value })} className={inputStyle} />
            <input aria-label="Maximum" type="number" step="any" value={r.max} placeholder="max" onChange={(e) => set(i, { max: e.target.value })} className={inputStyle} />
            <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="px-1 text-sm text-slate-500 hover:text-hazard-700" aria-label={`Remove ${r.name || "range"}`}>
              ✕
            </button>
          </div>
          {r.hint && <p className="mt-1 text-xs text-slate-500">{r.hint}</p>}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { name: "", min: "", max: "" }])} className="mt-2 text-sm font-medium text-brand-700 underline">
        Add required range
      </button>
    </div>
  );
}

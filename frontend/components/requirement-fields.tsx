"use client";

import { Field, inputStyle } from "@/components/listing-form";
import { checkAmount } from "@/lib/format";

export const DEFAULT_MAX_DISTANCE_KM = "150";

export interface NeedAmounts {
  quantity: string;
  maxPrice: string;
  maxDistance: string;
}

/** Plain-English problems with the amounts, or null. */
export function checkNeedAmounts(a: NeedAmounts): string | null {
  const q = Number(a.quantity);
  if (a.quantity.trim() === "" || !Number.isFinite(q) || q <= 0) return "Enter how many tonnes per month you need (more than 0).";
  const d = Number(a.maxDistance);
  if (a.maxDistance.trim() === "" || !Number.isFinite(d) || d <= 0) return "Enter the maximum distance in km (more than 0).";
  return checkAmount("Maximum price", a.maxPrice);
}

export function NeedAmountFields({ value, onChange, quantityHint }: { value: NeedAmounts; onChange: (v: NeedAmounts) => void; quantityHint?: string }) {
  return (
    <>
      <Field label="Quantity needed (tonnes per month)" hint={quantityHint}>
        <input type="number" min={0} step="any" value={value.quantity} onChange={(e) => onChange({ ...value, quantity: e.target.value })} className={inputStyle} />
      </Field>
      <Field label="Maximum price per tonne in ₹ (optional)" hint="Leave blank if you are open on price.">
        <input type="number" min={0} step="any" value={value.maxPrice} onChange={(e) => onChange({ ...value, maxPrice: e.target.value })} className={inputStyle} />
      </Field>
      <Field label="Maximum distance (km)" hint="Suppliers further than this from your facility are left out.">
        <input type="number" min={1} step="any" value={value.maxDistance} onChange={(e) => onChange({ ...value, maxDistance: e.target.value })} className={inputStyle} />
      </Field>
    </>
  );
}

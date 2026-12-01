"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FacilitySelect } from "@/components/listing-form";
import { checkNeedAmounts, DEFAULT_MAX_DISTANCE_KM, NeedAmountFields, type NeedAmounts } from "@/components/requirement-fields";
import { ReviewForm } from "@/components/review-form";
import { buildSpec, SpecEditor, type SpecRow } from "@/components/spec-editor";
import { api } from "@/lib/api";
import { decimalOrNull, specKey, statedMonthlyTonnes } from "@/lib/format";
import type { BuyerRequirement, Extraction, ExtractionFields, Facility, RequirementInput, SpecRange } from "@/lib/types";

/** Composition ranges the user confirmed become required ranges, e.g. SiO2 ≥ 35 % → SiO2_pct {min: 35}. */
function compositionSpec(fields: ExtractionFields): Record<string, Partial<SpecRange>> {
  const spec: Record<string, Partial<SpecRange>> = {};
  for (const c of fields.composition) {
    const key = specKey(c.component).replace(/_?pct$/i, "");
    if (!key || (c.percent_min === null && c.percent_max === null)) continue;
    spec[`${key}_pct`] = { ...(c.percent_min !== null && { min: c.percent_min }), ...(c.percent_max !== null && { max: c.percent_max }) };
  }
  return spec;
}

/**
 * Review the AI suggestion from a requirement spec and post it in one step.
 * Properties the document states are offered as ranges with blank bounds: whether "moisture 10 %" is a
 * minimum or a maximum is the buyer's call, not ours.
 */
export function RequirementFromDocument({ extraction, facilities }: { extraction: Extraction; facilities: Facility[] }) {
  const router = useRouter();
  const f = extraction.fields;
  const [facilityId, setFacilityId] = useState(String(facilities[0]?.id ?? ""));
  const [amounts, setAmounts] = useState<NeedAmounts>({ quantity: statedMonthlyTonnes(f.quantity, f.unit), maxPrice: "", maxDistance: DEFAULT_MAX_DISTANCE_KM });
  const [rows, setRows] = useState<SpecRow[]>(
    Object.entries(f.properties)
      .filter(([, v]) => v !== null)
      .map(([name, v]) => ({ name, min: "", max: "", hint: `Document states: ${String(v)}. Enter it as a minimum or maximum, or leave blank.` })),
  );
  const statedOther = f.quantity !== null && !statedMonthlyTonnes(f.quantity, f.unit);

  const validate = (fields: ExtractionFields): string | null => {
    if (!fields.category || fields.category.length < 2) return "Enter the material category, for example “Fly ash” or “Slag” (Material section).";
    if (!facilityId) return "Choose the facility that needs this material.";
    const built = buildSpec(rows);
    return checkNeedAmounts(amounts) ?? ("error" in built ? built.error : null);
  };

  const post = async (saved: Extraction) => {
    const v = saved.fields;
    const built = buildSpec(rows);
    if ("error" in built) throw new Error(built.error);
    const body: RequirementInput = {
      facility_id: Number(facilityId),
      material_name: v.material_name,
      category: v.category ?? "",
      quantity_tonnes_per_month: amounts.quantity.trim(),
      max_price_per_tonne: decimalOrNull(amounts.maxPrice),
      max_distance_km: amounts.maxDistance.trim(),
      spec: { ...compositionSpec(v), ...built.spec },
      extraction_id: saved.id,
    };
    const requirement = await api<BuyerRequirement>("/requirements", { method: "POST", body });
    router.push(`/buyer/requirements/${requirement.id}/matches`);
  };

  return (
    <ReviewForm
      extraction={extraction}
      validate={validate}
      actions={{ primary: "Post and see matches" }}
      onConfirmed={post}
      extra={
        <section className="space-y-6">
          <div>
            <h2 className="text-base font-semibold text-gray-900">What you need</h2>
            <p className="mt-1 text-sm text-gray-600">Composition ranges above are saved as required ranges. Add anything the document doesn’t state.</p>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <FacilitySelect facilities={facilities} value={facilityId} onChange={setFacilityId} />
              <NeedAmountFields
                value={amounts}
                onChange={setAmounts}
                quantityHint={statedOther ? `The document states ${f.quantity} ${f.unit ?? ""}. Enter tonnes per month yourself.` : undefined}
              />
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Other required ranges</h3>
            <SpecEditor rows={rows} onChange={setRows} />
          </div>
        </section>
      }
    />
  );
}

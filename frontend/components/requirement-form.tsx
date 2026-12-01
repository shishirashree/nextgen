"use client";

import { useState } from "react";
import { FacilitySelect, Field, inputStyle } from "@/components/listing-form";
import { checkNeedAmounts, DEFAULT_MAX_DISTANCE_KM, NeedAmountFields, type NeedAmounts } from "@/components/requirement-fields";
import { buildSpec, SpecEditor, specRows, type SpecRow } from "@/components/spec-editor";
import { api } from "@/lib/api";
import { decimalOrNull } from "@/lib/format";
import type { BuyerRequirement, Facility, RequirementInput, RequirementStatus } from "@/lib/types";

interface Props {
  facilities: Facility[];
  /** Edit an existing requirement; omit to post a new one. */
  requirement?: BuyerRequirement;
  onSaved: (r: BuyerRequirement) => void;
}

export function RequirementForm({ facilities, requirement, onSaved }: Props) {
  const [facilityId, setFacilityId] = useState(String(requirement?.facility_id ?? facilities[0]?.id ?? ""));
  const [material, setMaterial] = useState(requirement?.material_name ?? "");
  const [category, setCategory] = useState(requirement?.category ?? "");
  const [amounts, setAmounts] = useState<NeedAmounts>({
    quantity: requirement?.quantity_tonnes_per_month ?? "",
    maxPrice: requirement?.max_price_per_tonne ?? "",
    maxDistance: requirement?.max_distance_km ?? DEFAULT_MAX_DISTANCE_KM,
  });
  const [rows, setRows] = useState<SpecRow[]>(requirement ? specRows(requirement.spec) : [{ name: "moisture_pct", min: "", max: "" }]);
  const [status, setStatus] = useState<RequirementStatus>(requirement?.status ?? "open");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facilityId) return setError("Choose the facility that needs this material.");
    if (category.trim().length < 2) return setError("Enter the material category, for example “Fly ash” or “Slag”.");
    const invalid = checkNeedAmounts(amounts);
    if (invalid) return setError(invalid);
    const built = buildSpec(rows);
    if ("error" in built) return setError(built.error);

    const body: RequirementInput = {
      facility_id: Number(facilityId),
      material_name: material.trim() || null,
      category: category.trim(),
      quantity_tonnes_per_month: amounts.quantity.trim(),
      max_price_per_tonne: decimalOrNull(amounts.maxPrice),
      max_distance_km: amounts.maxDistance.trim(),
      spec: built.spec,
      ...(requirement && { status }),
    };
    setBusy(true);
    setError(null);
    try {
      onSaved(
        requirement
          ? await api<BuyerRequirement>(`/requirements/${requirement.id}`, { method: "PUT", body })
          : await api<BuyerRequirement>("/requirements", { method: "POST", body }),
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-8">
      <section className="grid gap-4 md:grid-cols-2">
        <Field label="Material (optional)" hint="A specific material, if you need one.">
          <input value={material} placeholder="e.g. Fly ash" onChange={(e) => setMaterial(e.target.value)} className={inputStyle} />
        </Field>
        <Field label="Category">
          <input value={category} placeholder="e.g. Coal combustion residue" onChange={(e) => setCategory(e.target.value)} className={inputStyle} />
        </Field>
        <FacilitySelect facilities={facilities} value={facilityId} onChange={setFacilityId} />
        <NeedAmountFields value={amounts} onChange={setAmounts} />
      </section>

      <section>
        <h2 className="text-base font-semibold text-gray-900">Required ranges</h2>
        <SpecEditor rows={rows} onChange={setRows} />
      </section>

      {requirement && (
        <section className="max-w-xs">
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as RequirementStatus)} className={inputStyle}>
              <option value="open">Open — looking for suppliers</option>
              <option value="closed">Closed — no longer needed</option>
            </select>
          </Field>
        </section>
      )}

      {error && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="rounded-md bg-emerald-600 px-5 py-2.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
        {busy ? "Saving…" : requirement ? "Save and see matches" : "Post and see matches"}
      </button>
    </form>
  );
}

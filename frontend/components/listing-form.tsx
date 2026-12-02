"use client";

import { useState } from "react";
import { HazardBadge } from "@/components/badges";
import { api } from "@/lib/api";
import { checkAmount, decimalOrNull, NOT_PROVIDED, propertyLabel, propertyValue, STANDARD_PROPERTIES } from "@/lib/format";
import type { Component, Facility, ListingInput, SupplierListing, SupplierStatus } from "@/lib/types";

export const inputStyle = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-500";

type ComponentRow = { [K in keyof Component]: string };
type PropertyRow = { name: string; value: string };

const text = (v: string | number | boolean | null | undefined) => (v === null || v === undefined ? "" : String(v));
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-slate-800">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function FacilitySelect({ facilities, value, onChange }: { facilities: Facility[]; value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Facility">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputStyle}>
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
            {f.city ? ` · ${f.city}` : ""}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function QuantityPriceFields(props: { quantity: string; price: string; onQuantity: (v: string) => void; onPrice: (v: string) => void; quantityHint?: string }) {
  return (
    <>
      <Field label="Quantity (tonnes per month)" hint={props.quantityHint}>
        <input type="number" min={0} step="any" value={props.quantity} placeholder={NOT_PROVIDED} onChange={(e) => props.onQuantity(e.target.value)} className={inputStyle} />
      </Field>
      <Field label="Price per tonne in ₹ (optional)" hint="Leave blank to show buyers “Not provided”.">
        <input type="number" min={0} step="any" value={props.price} placeholder={NOT_PROVIDED} onChange={(e) => props.onPrice(e.target.value)} className={inputStyle} />
      </Field>
    </>
  );
}

interface Props {
  facilities: Facility[];
  /** Edit an existing listing; omit to create a new one. */
  listing?: SupplierListing;
  /** documentError is set when the listing saved but its file upload failed. */
  onSaved: (listing: SupplierListing, documentError?: string) => void;
}

export function ListingForm({ facilities, listing, onSaved }: Props) {
  const [facilityId, setFacilityId] = useState(String(listing?.facility_id ?? facilities[0]?.id ?? ""));
  const [material, setMaterial] = useState(listing?.material_name ?? "");
  const [category, setCategory] = useState(listing?.material_category ?? "");
  const [title, setTitle] = useState(listing && listing.title !== listing.material_name ? listing.title : "");
  const [quantity, setQuantity] = useState(listing?.quantity_tonnes_per_month ?? "");
  const [price, setPrice] = useState(listing?.price_per_tonne ?? "");
  const [hazardous, setHazardous] = useState<"" | "yes" | "no">(listing ? (listing.is_hazardous ? "yes" : "no") : "");
  const [pooling, setPooling] = useState(listing?.allow_cluster_pooling ?? true);
  const [components, setComponents] = useState<ComponentRow[]>(
    (listing?.composition ?? []).map((c) => ({ component: c.component, cas_no: text(c.cas_no), percent_min: text(c.percent_min), percent_max: text(c.percent_max) })),
  );
  const [notes, setNotes] = useState(listing?.composition_notes ?? "");
  const [properties, setProperties] = useState<PropertyRow[]>(() => {
    const saved = listing?.properties ?? {};
    const names = [...STANDARD_PROPERTIES, ...Object.keys(saved).filter((k) => !STANDARD_PROPERTIES.includes(k))];
    return names.map((name) => ({ name, value: text(saved[name]) }));
  });
  const [newProperty, setNewProperty] = useState("");
  const [status, setStatus] = useState<SupplierStatus>(listing && listing.status !== "unclaimed_public" ? listing.status : "draft");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setComponent = (i: number, key: keyof Component, value: string) => setComponents(components.map((c, j) => (j === i ? { ...c, [key]: value } : c)));
  const addProperty = () => {
    const name = newProperty.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (!name || properties.some((p) => p.name === name)) return;
    setProperties([...properties, { name, value: "" }]);
    setNewProperty("");
  };

  const problem = (): string | null => {
    if (!facilityId) return "Choose the facility that produces this material.";
    if (material.trim().length < 2) return "Enter the material name.";
    if (category.trim().length < 2) return "Enter the material category, for example “Fly ash” or “Slag”.";
    if (hazardous === "") return "Say whether the material is hazardous.";
    return checkAmount("Quantity", quantity) ?? checkAmount("Price", price);
  };

  const submit = async (nextStatus: SupplierStatus) => {
    const invalid = problem();
    if (invalid) return setError(invalid);
    const body: ListingInput = {
      facility_id: Number(facilityId),
      material_name: material.trim(),
      category: category.trim(),
      title: title.trim() || null,
      quantity_tonnes_per_month: decimalOrNull(quantity),
      price_per_tonne: decimalOrNull(price),
      composition: components
        .filter((c) => c.component.trim())
        .map((c) => ({ component: c.component.trim(), cas_no: c.cas_no.trim() || null, percent_min: numOrNull(c.percent_min), percent_max: numOrNull(c.percent_max) })),
      composition_notes: notes.trim() || null,
      properties: Object.fromEntries(properties.map((p) => [p.name, propertyValue(p.value)])),
      is_hazardous: hazardous === "yes",
      allow_cluster_pooling: pooling,
      status: nextStatus,
    };
    setBusy(true);
    setError(null);
    let saved: SupplierListing;
    try {
      saved = listing
        ? await api<SupplierListing>(`/listings/${listing.id}`, { method: "PUT", body })
        : await api<SupplierListing>("/listings", { method: "POST", body });
    } catch (e) {
      setBusy(false);
      return setError((e as Error).message);
    }
    if (file) {
      const form = new FormData();
      form.append("file", file);
      try {
        saved = await api<SupplierListing>(`/listings/${saved.id}/document`, { method: "POST", body: form, timeoutMs: 60_000 });
      } catch (e) {
        setBusy(false);
        return onSaved(saved, (e as Error).message);
      }
    }
    setBusy(false);
    setFile(null);
    onSaved(saved);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(listing ? status : "active");
      }}
      className="space-y-8"
    >
      <section className="grid gap-4">
        <Field label="Material name">
          <input value={material} placeholder="e.g. Fly ash" onChange={(e) => setMaterial(e.target.value)} className={inputStyle} />
        </Field>
        <Field label="Category">
          <input value={category} placeholder="e.g. Coal combustion residue" onChange={(e) => setCategory(e.target.value)} className={inputStyle} />
        </Field>
        <Field label="Listing title (optional)" hint="Shown to buyers. Defaults to the material name.">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputStyle} />
        </Field>
        <FacilitySelect facilities={facilities} value={facilityId} onChange={setFacilityId} />
        <QuantityPriceFields quantity={quantity} price={price} onQuantity={setQuantity} onPrice={setPrice} />
        <Field label="Hazardous?">
          <select value={hazardous} onChange={(e) => setHazardous(e.target.value as "" | "yes" | "no")} className={inputStyle}>
            <option value="">Choose…</option>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
          {hazardous === "yes" && (
            <div className="mt-1">
              <HazardBadge />
            </div>
          )}
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={pooling} onChange={(e) => setPooling(e.target.checked)} className="mt-1 h-4 w-4 accent-brand-600" />
          <span>
            <span className="font-medium text-slate-800">Buyers may combine this with other suppliers</span>
            <span className="block text-slate-500">When no single supplier covers a buyer&apos;s need, they can ask you and up to 2 others together. Each supplier delivers separately.</span>
          </span>
        </label>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Composition</h2>
        {components.length === 0 && <p className="py-2 text-sm text-slate-500">{NOT_PROVIDED}</p>}
        {components.map((c, i) => (
          <div key={i} className="mt-2 grid grid-cols-[2fr_1.4fr_1fr_1fr_auto] gap-2">
            <input aria-label="Component" value={c.component} placeholder="Component, e.g. SiO2" onChange={(e) => setComponent(i, "component", e.target.value)} className={inputStyle} />
            <input aria-label="CAS number" value={c.cas_no} placeholder="CAS no." onChange={(e) => setComponent(i, "cas_no", e.target.value)} className={inputStyle} />
            <input aria-label="Minimum %" type="number" min={0} max={100} step="any" value={c.percent_min} placeholder="min %" onChange={(e) => setComponent(i, "percent_min", e.target.value)} className={inputStyle} />
            <input aria-label="Maximum %" type="number" min={0} max={100} step="any" value={c.percent_max} placeholder="max %" onChange={(e) => setComponent(i, "percent_max", e.target.value)} className={inputStyle} />
            <button type="button" onClick={() => setComponents(components.filter((_, j) => j !== i))} className="px-1 text-sm text-slate-500 hover:text-hazard-700" aria-label={`Remove ${c.component || "component"}`}>
              ✕
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setComponents([...components, { component: "", cas_no: "", percent_min: "", percent_max: "" }])} className="mt-2 text-sm font-medium text-brand-700 underline">
          Add component
        </button>
        <div className="mt-4 max-w-xl">
          <Field label="Composition notes (optional)">
            <textarea value={notes} rows={2} onChange={(e) => setNotes(e.target.value)} className={inputStyle} />
          </Field>
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Properties</h2>
        <div className="mt-2 grid gap-3">
          {properties.map((p, i) => (
            <Field key={p.name} label={propertyLabel(p.name)}>
              <input value={p.value} placeholder={NOT_PROVIDED} onChange={(e) => setProperties(properties.map((q, j) => (j === i ? { ...q, value: e.target.value } : q)))} className={inputStyle} />
            </Field>
          ))}
        </div>
        <div className="mt-3 flex max-w-sm gap-2">
          <input value={newProperty} placeholder="Other property name" onChange={(e) => setNewProperty(e.target.value)} className={inputStyle} />
          <button type="button" onClick={addProperty} className="whitespace-nowrap text-sm font-medium text-brand-700 underline">
            Add property
          </button>
        </div>
      </section>

      <section className="max-w-xl">
        <Field
          label={listing?.has_document ? "Replace document (optional)" : "SDS or test report (optional)"}
          hint="PDF, Word, PNG or JPG. Kept with the listing; only your company can open it."
        >
          <input
            type="file"
            accept=".pdf,.docx,.png,.jpg,.jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-slate-100 file:px-3 file:py-2"
          />
        </Field>
      </section>

      {listing && (
        <section className="max-w-xs">
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as SupplierStatus)} className={inputStyle}>
              <option value="draft">Draft — only you can see it</option>
              <option value="active">Active — buyers can find it</option>
              <option value="closed">Closed — no longer available</option>
            </select>
          </Field>
        </section>
      )}

      {error && (
        <p className="text-sm text-hazard-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" disabled={busy} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60">
          {busy ? "Saving…" : listing ? "Save changes" : "Publish listing"}
        </button>
        {!listing && (
          <button type="button" disabled={busy} onClick={() => submit("draft")} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            Save as draft
          </button>
        )}
      </div>
    </form>
  );
}

"use client";

import { useRef, useState } from "react";
import { HazardBadge } from "@/components/badges";
import { AiTag, btn } from "@/components/ui";
import { api } from "@/lib/api";
import { NOT_PROVIDED, propertyLabel, propertyValue } from "@/lib/format";
import type { Component, DocType, Extraction, ExtractionFields, PropertyValue } from "@/lib/types";

const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: "SDS", label: "Safety Data Sheet (SDS)" },
  { value: "TEST_REPORT", label: "Test report" },
  { value: "SPEC_SHEET", label: "Specification sheet" },
  { value: "REQUIREMENT_SPEC", label: "Requirement specification" },
  { value: "OTHER", label: "Other" },
];


type TextKey = "material_name" | "category" | "physical_form" | "hazard_classification" | "unit" | "location_text";
type ComponentRow = { [K in keyof Component]: string } & { snippetKey: string | null };
type PropertyRow = { name: string; value: string; snippetKey: string };

const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-500 focus:border-brand-700 focus:outline-none";

const toText = (v: PropertyValue | undefined) => (v === null || v === undefined ? "" : String(v));
const orNull = (s: string) => (s.trim() === "" ? null : s.trim());
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

function Snippet({ text }: { text: string | null | undefined }) {
  if (!text) return <p className="mt-1.5 text-xs text-slate-500">No source text: {NOT_PROVIDED.toLowerCase()} in the document</p>;
  return (
    <blockquote className="mt-2 border-l-2 border-accent-400 bg-white/70 px-2 py-1 font-mono text-xs text-slate-700" title="Exact text from the document">
      {text}
    </blockquote>
  );
}

/** One field per row. Values the AI read from the document are highlighted with an "AI" tag; its tooltip and the
 *  quote under the field show the exact source text to check against. */
function Row({ label, snippet, children }: { label: string; snippet: string | null | undefined; children: React.ReactNode }) {
  const ai = !!snippet;
  return (
    <div className={`my-2 rounded-xl p-3 ${ai ? "bg-accent-50 ring-1 ring-inset ring-accent-200" : "bg-white ring-1 ring-inset ring-slate-200"}`}>
      <div className="flex items-start gap-2">
        <label className="block min-w-0 flex-1">
          <span className="text-sm font-medium text-slate-800">{label}</span>
          <span className="mt-1 block">{children}</span>
        </label>
        {ai && <AiTag snippet={snippet ?? null} />}
      </div>
      <Snippet text={snippet} />
    </div>
  );
}

export type ReviewAction = "primary" | "secondary";

interface ReviewFormProps {
  extraction: Extraction;
  /** Extra inputs rendered above the buttons (e.g. listing details). */
  extra?: React.ReactNode;
  /** Return a message to block confirming, or null to continue. */
  validate?: (fields: ExtractionFields) => string | null;
  /** Button labels; defaults to a single "Confirm". */
  actions?: { primary: string; secondary?: string };
  /** Runs after the review is saved; its errors are shown on the form. */
  onConfirmed?: (saved: Extraction, action: ReviewAction) => void | Promise<void>;
}

export function ReviewForm({ extraction, extra, validate, actions, onConfirmed }: ReviewFormProps) {
  const f = extraction.fields;
  const snippets = extraction.source_snippets;
  const [text, setText] = useState<Record<TextKey, string>>({
    material_name: f.material_name ?? "",
    category: f.category ?? "",
    physical_form: f.physical_form ?? "",
    hazard_classification: f.hazard_classification ?? "",
    unit: f.unit ?? "",
    location_text: f.location_text ?? "",
  });
  const [docType, setDocType] = useState<DocType | "">(f.doc_type ?? "");
  const [hazardous, setHazardous] = useState<"" | "yes" | "no">(f.is_hazardous === null ? "" : f.is_hazardous ? "yes" : "no");
  const [quantity, setQuantity] = useState(f.quantity === null ? "" : String(f.quantity));
  const [components, setComponents] = useState<ComponentRow[]>(
    f.composition.map((c, i) => ({
      component: c.component,
      cas_no: c.cas_no ?? "",
      percent_min: toText(c.percent_min),
      percent_max: toText(c.percent_max),
      snippetKey: `composition.${i}`,
    })),
  );
  const [properties, setProperties] = useState<PropertyRow[]>(
    Object.entries(f.properties).map(([name, value]) => ({ name, value: toText(value), snippetKey: `properties.${name}` })),
  );
  const [newProperty, setNewProperty] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(extraction.reviewed);
  const action = useRef<ReviewAction>("primary");

  const textField = (key: TextKey) => (
    <input value={text[key]} placeholder={NOT_PROVIDED} onChange={(e) => setText({ ...text, [key]: e.target.value })} className={input} />
  );
  const setComponent = (i: number, key: keyof Component, value: string) =>
    setComponents(components.map((c, j) => (j === i ? { ...c, [key]: value } : c)));

  const addProperty = () => {
    const name = newProperty.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (!name || properties.some((p) => p.name === name)) return;
    setProperties([...properties, { name, value: "", snippetKey: `properties.${name}` }]);
    setNewProperty("");
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: ExtractionFields = {
      doc_type: docType || null,
      material_name: orNull(text.material_name),
      category: orNull(text.category),
      physical_form: orNull(text.physical_form),
      composition: components
        .filter((c) => c.component.trim())
        .map((c) => ({
          component: c.component.trim(),
          cas_no: orNull(c.cas_no),
          percent_min: numOrNull(c.percent_min),
          percent_max: numOrNull(c.percent_max),
        })),
      properties: Object.fromEntries(properties.map((p) => [p.name, propertyValue(p.value)])),
      hazard_classification: orNull(text.hazard_classification),
      is_hazardous: hazardous === "" ? null : hazardous === "yes",
      quantity: numOrNull(quantity),
      unit: orNull(text.unit),
      location_text: orNull(text.location_text),
    };
    const invalid = validate?.(body) ?? null;
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const saved = await api<Extraction>(`/extractions/${extraction.id}`, { method: "PUT", body });
      setConfirmed(true);
      await onConfirmed?.(saved, action.current);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={confirm} className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-card border border-accent-200 bg-accent-50 p-4 text-sm text-accent-800">
        These values are an <strong>AI suggestion</strong> read from <em>{extraction.original_filename}</em>. Fields marked <AiTag snippet={null} /> came from
        the document: check each one against the source text under it, edit anything that is wrong, then confirm. Fields the document does not state are left
        as {NOT_PROVIDED}.
      </div>
      {extraction.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
          {extraction.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <section>
        <h2 className="text-base font-semibold text-slate-900">Material</h2>
        <Row label="Document type" snippet={snippets.doc_type}>
          <select value={docType} onChange={(e) => setDocType(e.target.value as DocType | "")} className={input}>
            <option value="">{NOT_PROVIDED}</option>
            {DOC_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Material name" snippet={snippets.material_name}>{textField("material_name")}</Row>
        <Row label="Category" snippet={snippets.category}>{textField("category")}</Row>
        <Row label="Physical form" snippet={snippets.physical_form}>{textField("physical_form")}</Row>
        <Row label="Quantity" snippet={snippets.quantity ?? snippets.unit}>
          <div className="flex gap-2">
            <input type="number" min={0} step="any" value={quantity} placeholder={NOT_PROVIDED} onChange={(e) => setQuantity(e.target.value)} className={input} />
            <input value={text.unit} placeholder="Unit" onChange={(e) => setText({ ...text, unit: e.target.value })} className={`${input} w-40`} />
          </div>
        </Row>
        <Row label="Location" snippet={snippets.location_text}>{textField("location_text")}</Row>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Hazards</h2>
        <Row label="Hazard classification" snippet={snippets.hazard_classification}>{textField("hazard_classification")}</Row>
        <Row label="Hazardous?" snippet={snippets.is_hazardous}>
          <select value={hazardous} onChange={(e) => setHazardous(e.target.value as "" | "yes" | "no")} className={input}>
            <option value="">{NOT_PROVIDED}</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
          {hazardous === "yes" && (
            <div className="mt-1">
              <HazardBadge />
            </div>
          )}
        </Row>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Composition</h2>
        {components.length === 0 && <p className="py-2 text-sm text-slate-500">{NOT_PROVIDED}</p>}
        {components.map((c, i) => (
          <div key={i} className={`my-2 rounded-xl p-3 ${c.snippetKey && snippets[c.snippetKey] ? "bg-accent-50 ring-1 ring-inset ring-accent-200" : "bg-white ring-1 ring-inset ring-slate-200"}`}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1.4fr_1fr_1fr_auto]">
              <input aria-label="Component" value={c.component} placeholder="Component" onChange={(e) => setComponent(i, "component", e.target.value)} className={input} />
              <input aria-label="CAS number" value={c.cas_no} placeholder="CAS no." onChange={(e) => setComponent(i, "cas_no", e.target.value)} className={input} />
              <input aria-label="Minimum %" type="number" min={0} max={100} step="any" value={c.percent_min} placeholder="min %" onChange={(e) => setComponent(i, "percent_min", e.target.value)} className={input} />
              <input aria-label="Maximum %" type="number" min={0} max={100} step="any" value={c.percent_max} placeholder="max %" onChange={(e) => setComponent(i, "percent_max", e.target.value)} className={input} />
              <button type="button" onClick={() => setComponents(components.filter((_, j) => j !== i))} className="px-1 text-sm text-slate-600 hover:text-hazard-700" aria-label={`Remove ${c.component || "component"}`}>
                ✕
              </button>
            </div>
            <Snippet text={c.snippetKey ? snippets[c.snippetKey] : null} />
          </div>
        ))}
        <button
          type="button"
          onClick={() => setComponents([...components, { component: "", cas_no: "", percent_min: "", percent_max: "", snippetKey: null }])}
          className="mt-2 text-sm font-medium text-brand-700 underline"
        >
          Add component
        </button>
      </section>

      <section>
        <h2 className="text-base font-semibold text-slate-900">Properties</h2>
        {properties.map((p, i) => (
          <Row key={p.name} label={propertyLabel(p.name)} snippet={snippets[p.snippetKey]}>
            <input
              value={p.value}
              placeholder={NOT_PROVIDED}
              onChange={(e) => setProperties(properties.map((q, j) => (j === i ? { ...q, value: e.target.value } : q)))}
              className={input}
            />
          </Row>
        ))}
        <div className="mt-2 flex max-w-sm gap-2">
          <input value={newProperty} placeholder="Other property name" onChange={(e) => setNewProperty(e.target.value)} className={input} />
          <button type="button" onClick={addProperty} className="whitespace-nowrap text-sm font-medium text-brand-700 underline">
            Add property
          </button>
        </div>
      </section>

      {extra}
      {error && (
        <p className="text-sm text-hazard-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={busy}
          onClick={() => (action.current = "primary")}
          className={btn.primary}
        >
          {busy ? "Saving…" : (actions?.primary ?? (confirmed ? "Save changes" : "Confirm"))}
        </button>
        {actions?.secondary && (
          <button
            type="submit"
            disabled={busy}
            onClick={() => (action.current = "secondary")}
            className={btn.secondary}
          >
            {actions.secondary}
          </button>
        )}
        {confirmed && !actions && <span className="text-sm text-brand-700">Reviewed and saved.</span>}
      </div>
    </form>
  );
}

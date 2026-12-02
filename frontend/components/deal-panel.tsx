"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { rupees } from "@/lib/format";
import type { Deal, DealTerms, EnquiryDetail, EnquiryStatus, RatingInput, Side } from "@/lib/types";

export const FREIGHT_TERMS = { buyer: "Freight paid by the buyer", supplier: "Freight paid by the supplier" } as const;

export function hazardBlocked(d: EnquiryDetail): boolean {
  return d.is_hazardous && !d.buyer.spcb_authorised;
}

function useAction(onChange: (d: EnquiryDetail) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (path: string, body?: unknown, method?: string) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<EnquiryDetail>(path, { method: method ?? "POST", body }));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Err({ text }: { text: string | null }) {
  return text ? (
    <p className="mt-2 text-xs text-hazard-700" role="alert">
      {text}
    </p>
  ) : null;
}

/** Sample test (from Quote) and Delivered (from Terms agreed), each with an optional note. */
function MoveWithNote({ detail, target, onChange }: { detail: EnquiryDetail; target: Extract<EnquiryStatus, "sample_test" | "delivered">; onChange: (d: EnquiryDetail) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction(onChange);
  const label = target === "sample_test" ? "Move to Sample test" : "Mark delivered";
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
        {label}
      </button>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <label className="block text-slate-700">
        Note {target === "sample_test" ? "(what is being tested, sample size, lab)" : "(optional)"}
        <textarea
          rows={2}
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 focus:border-brand-700 focus:outline-none"
        />
      </label>
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={() => run(`/enquiries/${detail.id}/status`, { status: target, note: note.trim() || null }).then((ok) => ok && setOpen(false))}
          className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
        >
          {busy ? "Saving…" : label}
        </button>
        <button onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
      </div>
      <Err text={error} />
    </div>
  );
}

export function TermsTable({ deal }: { deal: Deal }) {
  const t = deal.terms;
  const rows: [string, React.ReactNode][] = [
    ["Material", deal.material_name],
    ["Quantity", `${Number(t.quantity_tonnes).toLocaleString("en-IN")} tonnes`],
    ["Price", `${rupees(t.price_per_tonne)} / tonne`],
    ["Freight terms", FREIGHT_TERMS[t.freight_by]],
    ["Delivery schedule", t.delivery_schedule || "Not provided"],
    ["Payment terms", t.payment_terms || "Not provided"],
    ["Deal value", <span key="v" className="font-semibold">{rupees(deal.deal_value)}</span>],
    [`Platform fee (Assumption: ${Number(deal.platform_fee_percent)}% of deal value)`, rupees(deal.platform_fee)],
  ];
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5">
          <dt className="text-slate-500">{k}</dt>
          <dd className="whitespace-pre-line text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function TermsForm({ deal, onSave, onCancel, busy }: { deal: Deal; onSave: (t: DealTerms) => void; onCancel: () => void; busy: boolean }) {
  const [t, setT] = useState<DealTerms>(deal.terms);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof DealTerms, v: string) => setT({ ...t, [k]: v });
  const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
  const value = Number(t.price_per_tonne) * Number(t.quantity_tonnes);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!(Number(t.quantity_tonnes) > 0)) return setError("Quantity must be above 0 tonnes.");
    if (t.price_per_tonne.trim() === "" || !(Number(t.price_per_tonne) >= 0)) return setError("Enter the price per tonne.");
    setError(null);
    onSave({ ...t, delivery_schedule: t.delivery_schedule.trim(), payment_terms: t.payment_terms.trim() });
  };
  return (
    <form onSubmit={submit} className="space-y-2 text-sm" noValidate>
      <p className="text-slate-700">
        Material: <span className="font-medium">{deal.material_name}</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-slate-700">
          Quantity (tonnes)
          <input inputMode="decimal" value={t.quantity_tonnes} onChange={(e) => set("quantity_tonnes", e.target.value)} className={input} />
        </label>
        <label className="text-slate-700">
          Price (₹ / tonne)
          <input inputMode="decimal" value={t.price_per_tonne} onChange={(e) => set("price_per_tonne", e.target.value)} className={input} />
        </label>
      </div>
      <label className="block text-slate-700">
        Freight terms
        <select value={t.freight_by} onChange={(e) => set("freight_by", e.target.value)} className={input}>
          <option value="buyer">{FREIGHT_TERMS.buyer}</option>
          <option value="supplier">{FREIGHT_TERMS.supplier}</option>
        </select>
      </label>
      <label className="block text-slate-700">
        Delivery schedule
        <textarea rows={2} maxLength={2000} value={t.delivery_schedule} onChange={(e) => set("delivery_schedule", e.target.value)} className={input} />
      </label>
      <label className="block text-slate-700">
        Payment terms
        <textarea
          rows={2}
          maxLength={2000}
          placeholder="For example: 30 days after each delivery, by bank transfer"
          value={t.payment_terms}
          onChange={(e) => set("payment_terms", e.target.value)}
          className={input}
        />
      </label>
      {Number.isFinite(value) && value > 0 && <p className="text-xs text-slate-600">Deal value: {rupees(value.toFixed(2))}</p>}
      <p className="text-xs text-slate-500">Saving changes clears both acceptances, so each company accepts exactly what is written.</p>
      <Err text={error} />
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60">
          {busy ? "Saving…" : "Save terms"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="flex items-center justify-between gap-2">
      <legend className="sr-only">{label}</legend>
      <span className="text-slate-700" aria-hidden>
        {label}
      </span>
      <span className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={`cursor-pointer rounded px-2 py-0.5 text-xs ${value === n ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-700"}`}>
            <input type="radio" name={label} value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
            {n}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

function RatingForm({ detail, onChange }: { detail: EnquiryDetail; onChange: (d: EnquiryDetail) => void }) {
  const [r, setR] = useState<RatingInput>({ quality: 0, timeliness: 0, communication: 0, comment: null });
  const { busy, error, run } = useAction(onChange);
  const other = detail.my_side === "buyer" ? detail.supplier.name : detail.buyer.name;
  const ready = r.quality > 0 && r.timeliness > 0 && r.communication > 0;
  return (
    <form
      id="rating-form"
      className="scroll-mt-24 space-y-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) run(`/enquiries/${detail.id}/ratings`, { ...r, comment: r.comment?.trim() || null });
      }}
    >
      <p className="font-medium text-slate-900">Rate {other}</p>
      <p className="text-xs text-slate-500">1 = poor, 5 = excellent. Your company can rate once per deal.</p>
      <Stars label="Quality" value={r.quality} onChange={(v) => setR({ ...r, quality: v })} />
      <Stars label="Timeliness" value={r.timeliness} onChange={(v) => setR({ ...r, timeliness: v })} />
      <Stars label="Communication" value={r.communication} onChange={(v) => setR({ ...r, communication: v })} />
      <label className="block text-slate-700">
        Comment (optional)
        <textarea
          rows={2}
          maxLength={2000}
          value={r.comment ?? ""}
          onChange={(e) => setR({ ...r, comment: e.target.value })}
          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 focus:border-brand-700 focus:outline-none"
        />
      </label>
      <button disabled={!ready || busy} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50">
        {busy ? "Saving…" : "Submit rating"}
      </button>
      <Err text={error} />
    </form>
  );
}

const SIDE_NAME: Record<Side, string> = { buyer: "Buyer", supplier: "Supplier" };

export function DealPanel({ detail, onChange }: { detail: EnquiryDetail; onChange: (d: EnquiryDetail) => void }) {
  const [editing, setEditing] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const deal = detail.deal;
  const quoteAccepted = detail.quotes.some((q) => q.status === "accepted");
  const iAccepted = deal ? (detail.my_side === "buyer" ? deal.buyer_accepted : deal.supplier_accepted) : false;
  const rated = detail.ratings.some((r) => r.from_side === detail.my_side);

  return (
    <section className="rounded-card border border-line p-4 bg-white" aria-label="Deal summary">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Deal summary</h2>
        {deal && (
          <Link href={`/deals/${detail.id}/summary`} className="text-sm text-brand-700 underline">
            Printable summary
          </Link>
        )}
      </div>

      {detail.status === "quote" && (
        <div className="mt-2">
          <MoveWithNote detail={detail} target="sample_test" onChange={onChange} />
        </div>
      )}

      {!deal && !quoteAccepted && <p className="mt-1 text-sm text-slate-500">Once a quote is accepted, either company can create the deal summary.</p>}
      {!deal && quoteAccepted && (
        <div className="mt-3">
          <p className="text-sm text-slate-600">Fills in material, quantity, price and freight terms from the accepted quote. You can edit them.</p>
          <button
            disabled={busy}
            onClick={() => run(`/enquiries/${detail.id}/deal`)}
            className="mt-2 rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {busy ? "Creating…" : "Create deal summary"}
          </button>
        </div>
      )}

      {deal && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-500">Deal summary / Letter of Intent — not a legal contract.</p>
          {editing ? (
            <TermsForm
              deal={deal}
              busy={busy}
              onCancel={() => setEditing(false)}
              onSave={(t) => run(`/enquiries/${detail.id}/deal`, t, "PUT").then((ok) => ok && setEditing(false))}
            />
          ) : (
            <TermsTable deal={deal} />
          )}

          {deal.status === "draft" && !editing && (
            <>
              <ul className="space-y-0.5 text-sm">
                {(["buyer", "supplier"] as Side[]).map((s) => {
                  const ok = s === "buyer" ? deal.buyer_accepted : deal.supplier_accepted;
                  return (
                    <li key={s} className={ok ? "text-brand-700" : "text-slate-500"}>
                      {ok ? "✓" : "○"} {SIDE_NAME[s]} {ok ? "accepted" : "has not accepted yet"}
                    </li>
                  );
                })}
              </ul>
              {hazardBlocked(detail) ? (
                <p className="rounded-card border border-accent-200 bg-accent-50 p-3 text-sm text-accent-800" role="alert">
                  This material requires an SPCB-authorised receiver. The buyer&apos;s company is not marked as SPCB-authorised, so the terms
                  can&apos;t be agreed on SymbioMatch.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={busy || iAccepted}
                    onClick={() => run(`/enquiries/${detail.id}/deal/accept`)}
                    className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50"
                  >
                    {iAccepted ? "You accepted" : "Accept terms"}
                  </button>
                  <button onClick={() => setEditing(true)} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    Edit terms
                  </button>
                </div>
              )}
            </>
          )}

          {detail.status === "terms_agreed" && <MoveWithNote detail={detail} target="delivered" onChange={onChange} />}

          {detail.status === "delivered" && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              {detail.ratings.map((r) => (
                <p key={r.id} className="text-sm text-slate-700">
                  {SIDE_NAME[r.from_side]} rated: quality {r.quality}, timeliness {r.timeliness}, communication {r.communication}
                  {r.comment ? ` — “${r.comment}”` : ""}
                </p>
              ))}
              {!rated && <RatingForm detail={detail} onChange={onChange} />}
            </div>
          )}
        </div>
      )}
      <Err text={error} />
    </section>
  );
}

"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { dateOnly, rupees } from "@/lib/format";
import type { EnquiryDetail, FreightBy, Quote, QuoteInput } from "@/lib/types";

const FREIGHT: Record<FreightBy, string> = { buyer: "Buyer pays freight", supplier: "Supplier pays freight (delivered price)" };
const QUOTE_STATUS = { sent: "Waiting for the buyer", accepted: "Accepted", rejected: "Rejected" } as const;

function todayIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function QuoteLine({ q }: { q: Quote }) {
  return (
    <div className="text-sm">
      <p className="font-medium text-slate-900">
        {rupees(q.price_per_tonne)} / tonne × {Number(q.quantity_tonnes).toLocaleString("en-IN")} t
      </p>
      <p className="text-slate-600">
        {FREIGHT[q.freight_by]} · valid until {dateOnly(q.valid_until)}
      </p>
      <p className={`text-xs ${q.status === "accepted" ? "text-brand-700" : "text-slate-500"}`}>{QUOTE_STATUS[q.status]}</p>
    </div>
  );
}

function SendQuoteForm({ enquiryId, onDone }: { enquiryId: number; onDone: (d: EnquiryDetail) => void }) {
  const [form, setForm] = useState<QuoteInput>({ price_per_tonne: "", quantity_tonnes: "", freight_by: "buyer", valid_until: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof QuoteInput, v: string) => setForm({ ...form, [k]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(Number(form.price_per_tonne) >= 0) || form.price_per_tonne.trim() === "") return setError("Enter the price per tonne.");
    if (!(Number(form.quantity_tonnes) > 0)) return setError("Enter a quantity above 0 tonnes.");
    if (!form.valid_until) return setError("Choose how long the quote is valid.");
    setBusy(true);
    setError(null);
    try {
      onDone(await api<EnquiryDetail>(`/enquiries/${enquiryId}/quotes`, { body: form }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none";
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 text-sm" noValidate>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-slate-700">
          Price (₹ / tonne)
          <input inputMode="decimal" value={form.price_per_tonne} onChange={(e) => set("price_per_tonne", e.target.value)} className={input} />
        </label>
        <label className="text-slate-700">
          Quantity (tonnes)
          <input inputMode="decimal" value={form.quantity_tonnes} onChange={(e) => set("quantity_tonnes", e.target.value)} className={input} />
        </label>
      </div>
      <label className="block text-slate-700">
        Freight paid by
        <select value={form.freight_by} onChange={(e) => set("freight_by", e.target.value)} className={input}>
          <option value="buyer">Buyer</option>
          <option value="supplier">Supplier</option>
        </select>
      </label>
      <label className="block text-slate-700">
        Valid until
        <input type="date" min={todayIso()} value={form.valid_until} onChange={(e) => set("valid_until", e.target.value)} className={input} />
      </label>
      {error && (
        <p className="text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
      <button disabled={busy} className="rounded-full bg-brand-600 px-4 py-1.5 font-medium text-white hover:bg-brand-700 disabled:opacity-60">
        {busy ? "Sending…" : "Send quote"}
      </button>
    </form>
  );
}

export function QuotePanel({ detail, onChange }: { detail: EnquiryDetail; onChange: (d: EnquiryDetail) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = detail.quotes.find((q) => q.status === "sent");
  const accepted = detail.quotes.find((q) => q.status === "accepted");
  const past = detail.quotes.filter((q) => q !== pending && q !== accepted);

  const answer = async (q: Quote, verb: "accept" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<EnquiryDetail>(`/enquiries/${detail.id}/quotes/${q.id}/${verb}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-card border border-slate-200 p-4 bg-white" aria-label="Quote">
      <h2 className="font-semibold text-slate-900">Quote</h2>
      {accepted && (
        <div className="mt-2">
          <QuoteLine q={accepted} />
        </div>
      )}
      {pending && (
        <div className="mt-2 rounded-card border border-brand-200 bg-brand-50/50 p-3">
          <QuoteLine q={pending} />
          {detail.my_side === "buyer" && (
            <div className="mt-2 flex gap-2">
              <button
                disabled={busy}
                onClick={() => answer(pending, "accept")}
                className="rounded-full bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                Accept quote
              </button>
              <button
                disabled={busy}
                onClick={() => answer(pending, "reject")}
                className="rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      )}
      {!accepted && !pending && detail.my_side === "buyer" && <p className="mt-1 text-sm text-slate-500">Waiting for the supplier to send a quote.</p>}
      {!accepted && !pending && detail.my_side === "supplier" && detail.status === "enquiry" && <SendQuoteForm enquiryId={detail.id} onDone={onChange} />}
      {error && (
        <p className="mt-2 text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
      {past.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-slate-600 underline">Earlier quotes ({past.length})</summary>
          <div className="mt-2 space-y-2">
            {past.map((q) => (
              <QuoteLine key={q.id} q={q} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

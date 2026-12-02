"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { Ticket, TicketCategory } from "@/lib/types";

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  account: "Account",
  listing: "Listing",
  deal: "Deal",
  bug: "Something is broken",
  other: "Other",
  callback: "Callback request",
};

/** Categories a user can pick on the support form. Callbacks have their own "Request a callback" form. */
const FORM_CATEGORIES: Exclude<TicketCategory, "callback">[] = ["account", "listing", "deal", "bug", "other"];

/** "Contact support": creates a ticket the user can follow on the Help page. */
export function SupportForm({ onCreated }: { onCreated: (t: Ticket) => void }) {
  const [category, setCategory] = useState<TicketCategory>("account");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const ticket = await api<Ticket>("/support/tickets", { body: { category, subject, message } });
      onCreated(ticket);
      setSent(ticket.id);
      setSubject("");
      setMessage("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none";
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium text-slate-700">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value as TicketCategory)} className={input}>
          {FORM_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {CATEGORY_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Subject
        <input value={subject} onChange={(e) => setSubject(e.target.value)} required minLength={3} maxLength={200} className={input} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        What happened?
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          minLength={10}
          maxLength={5000}
          rows={4}
          className={input}
          placeholder="Describe the problem and the page you were on."
        />
      </label>
      {error && (
        <p className="text-sm text-hazard-700" role="alert">
          {error}
        </p>
      )}
      {sent !== null && (
        <p className="text-sm text-brand-700" role="status">
          Ticket #{sent} sent. You can follow it below.
        </p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send to support"}
      </button>
    </form>
  );
}

export function TicketStatusBadge({ status }: { status: Ticket["status"] }) {
  return status === "open" ? (
    <span className="rounded bg-accent-50 px-2 py-0.5 text-xs font-medium text-accent-800">Open</span>
  ) : (
    <span className="rounded bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800">Resolved</span>
  );
}

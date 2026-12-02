"use client";

import { useState } from "react";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { CATEGORY_LABELS, TicketStatusBadge } from "@/components/support-form";
import { PageHeader, Pill } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { AdminTicket, TicketStatus } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Queue = "tickets" | "callbacks";

const QUEUES: { id: Queue; title: string; text: string; filters: { id: TicketStatus | "all"; label: string }[] }[] = [
  {
    id: "tickets",
    title: "Support tickets",
    text: "Tickets raised by suppliers and buyers from the Help page. Resolve them once handled.",
    filters: [
      { id: "open", label: "Open" },
      { id: "resolved", label: "Resolved" },
      { id: "all", label: "All" },
    ],
  },
  {
    id: "callbacks",
    title: "Callback queue",
    text: "People who asked to be phoned, logged in or not. Call them in their preferred language, then mark them called.",
    filters: [
      { id: "open", label: "To call" },
      { id: "resolved", label: "Called" },
      { id: "all", label: "All" },
    ],
  },
];

const LANGUAGE_NAMES: Record<string, string> = { en: "English", kn: "Kannada", hi: "Hindi" };

function TicketRow({ ticket, onResolved }: { ticket: AdminTicket; onResolved: () => void }) {
  const callback = ticket.category === "callback";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolve() {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/support/tickets/${ticket.id}/resolve`, { method: "POST" });
      onResolved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <li className="rounded-card border border-slate-200 p-4 text-sm bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium text-slate-900">
            #{ticket.id} {ticket.subject}
          </p>
          {callback ? (
            <p className="text-slate-700">
              <a href={`tel:${ticket.phone}`} className="font-medium text-brand-700 underline">
                {ticket.phone}
              </a>{" "}
              · {ticket.contact_name} · {LANGUAGE_NAMES[ticket.preferred_language ?? ""] ?? ticket.preferred_language} · {ticket.preferred_time}
            </p>
          ) : null}
          <p className="text-slate-500">
            {CATEGORY_LABELS[ticket.category]} · {ticket.user_email ? `${ticket.user_email} (${ticket.user_role})` : "Not logged in"} ·{" "}
            {ticket.company_name ?? "No company"} · {dateTime(ticket.created_at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TicketStatusBadge status={ticket.status} />
          {ticket.status === "open" && (
            <button
              onClick={resolve}
              disabled={busy}
              className="rounded-full bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {busy ? "Saving…" : callback ? "Mark called" : "Mark resolved"}
            </button>
          )}
        </div>
      </div>
      {ticket.message && <p className="mt-2 whitespace-pre-wrap text-slate-700">{ticket.message}</p>}
      {error && (
        <p className="mt-2 text-hazard-700" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export default function AdminSupportPage() {
  const [queue, setQueue] = useState<Queue>("tickets");
  const [filter, setFilter] = useState<TicketStatus | "all">("open");
  const { data, error, loading, reload } = useApi<AdminTicket[]>(`/admin/support/tickets?queue=${queue}${filter === "all" ? "" : `&status=${filter}`}`);
  const current = QUEUES.find((q) => q.id === queue)!;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={current.title} subtitle={current.text} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="group" aria-label="Queue">
          {QUEUES.map((q) => (
            <Pill
              key={q.id}
              active={queue === q.id}
              onClick={() => {
                setQueue(q.id);
                setFilter("open");
              }}
            >
              {q.title}
            </Pill>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Status
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as TicketStatus | "all")}
            className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800"
          >
            {current.filters.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4">
        {loading && <Loading label="Loading…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && data.length === 0 && <Empty title={queue === "callbacks" ? "No callbacks here" : filter === "open" ? "No open tickets" : "No tickets"} />}
        {data && data.length > 0 && (
          <ul className="space-y-3">
            {data.map((t) => (
              <TicketRow key={t.id} ticket={t} onResolved={reload} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

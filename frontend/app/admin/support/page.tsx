"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { CATEGORY_LABELS, TicketStatusBadge } from "@/components/support-form";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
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
    <li className="rounded-lg border border-gray-200 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium text-gray-900">
            #{ticket.id} {ticket.subject}
          </p>
          {callback ? (
            <p className="text-gray-700">
              <a href={`tel:${ticket.phone}`} className="font-medium text-emerald-700 underline">
                {ticket.phone}
              </a>{" "}
              · {ticket.contact_name} · {LANGUAGE_NAMES[ticket.preferred_language ?? ""] ?? ticket.preferred_language} · {ticket.preferred_time}
            </p>
          ) : null}
          <p className="text-gray-500">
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
              className="rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "Saving…" : callback ? "Mark called" : "Mark resolved"}
            </button>
          )}
        </div>
      </div>
      {ticket.message && <p className="mt-2 whitespace-pre-wrap text-gray-700">{ticket.message}</p>}
      {error && (
        <p className="mt-2 text-red-700" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export default function AdminSupportPage() {
  const { me, logout } = useAuth();
  const router = useRouter();
  const [queue, setQueue] = useState<Queue>("tickets");
  const [filter, setFilter] = useState<TicketStatus | "all">("open");
  const { data, error, loading, reload } = useApi<AdminTicket[]>(`/admin/support/tickets?queue=${queue}${filter === "all" ? "" : `&status=${filter}`}`);
  const current = QUEUES.find((q) => q.id === queue)!;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between">
        <p className="text-lg font-semibold text-gray-900">
          Symbio<span className="text-emerald-600">Match</span> admin
        </p>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-600">{me?.user.email}</span>
          <button
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="rounded-md border border-gray-300 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50"
          >
            Log out
          </button>
        </div>
      </div>
      <nav className="mt-6 flex gap-1 border-b border-gray-200" role="tablist">
        {QUEUES.map((q) => (
          <button
            key={q.id}
            role="tab"
            aria-selected={queue === q.id}
            onClick={() => {
              setQueue(q.id);
              setFilter("open");
            }}
            className={`border-b-2 px-4 py-2 text-sm font-medium ${queue === q.id ? "border-emerald-600 text-emerald-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
          >
            {q.title}
          </button>
        ))}
      </nav>
      <h1 className="mt-6 text-2xl font-semibold text-gray-900">{current.title}</h1>
      <p className="mt-1 text-sm text-gray-600">{current.text}</p>
      <div className="mt-4 flex gap-2" role="group" aria-label="Filter by status">
        {current.filters.map((f) => (
          <button
            key={f.id}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${filter === f.id ? "bg-emerald-600 text-white" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            {f.label}
          </button>
        ))}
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
    </main>
  );
}

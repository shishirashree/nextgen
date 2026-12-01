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

const FILTERS: { id: TicketStatus | "all"; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
  { id: "all", label: "All" },
];

function TicketRow({ ticket, onResolved }: { ticket: AdminTicket; onResolved: () => void }) {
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
          <p className="text-gray-500">
            {CATEGORY_LABELS[ticket.category]} · {ticket.user_email} ({ticket.user_role}) · {ticket.company_name ?? "No company"} ·{" "}
            {dateTime(ticket.created_at)}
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
              {busy ? "Resolving…" : "Mark resolved"}
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-gray-700">{ticket.message}</p>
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
  const [filter, setFilter] = useState<TicketStatus | "all">("open");
  const { data, error, loading, reload } = useApi<AdminTicket[]>(`/admin/support/tickets${filter === "all" ? "" : `?status=${filter}`}`);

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
      <h1 className="mt-6 text-2xl font-semibold text-gray-900">Support tickets</h1>
      <p className="mt-1 text-sm text-gray-600">Tickets raised by suppliers and buyers from the Help page. Resolve them once handled.</p>
      <div className="mt-4 flex gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${filter === f.id ? "bg-emerald-600 text-white" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {loading && <Loading label="Loading tickets…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && data.length === 0 && <Empty title={filter === "open" ? "No open tickets" : "No tickets"} />}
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

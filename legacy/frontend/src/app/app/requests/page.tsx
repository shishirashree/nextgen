"use client";

import { Check, CheckCheck, Inbox, MessageSquare, Send, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { RoleGate } from "@/components/app-shell";
import { RequestBadge } from "@/components/status";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, duration, inr, km, shortInr, timeAgo, tonnes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { ConnectionRequest, RequestStatus } from "@/lib/types";

const FILTERS: (RequestStatus | "all")[] = ["all", "pending", "accepted", "rejected", "completed"];

function RequestCard({ r, isSupplier, onChange }: { r: ConnectionRequest; isSupplier: boolean; onChange: (r: ConnectionRequest) => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const s = r.estimate_snapshot;

  const update = async (status: RequestStatus) => {
    setBusy(status);
    try {
      const updated = await api<ConnectionRequest>(`/requests/${r.id}`, {
        method: "PATCH",
        json: { status, supplier_response: reply || undefined },
      });
      onChange(updated);
      toast.success(`Request ${status}`);
      setReply("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="animate-fade-up p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <RequestBadge status={r.status} />
            <span className="text-xs text-ink-muted">#{r.id} · {timeAgo(r.created_at)}</span>
            {r.is_demo && <DemoBadge />}
          </div>
          <h3 className="mt-2 font-semibold">
            {isSupplier ? r.buyer.organization : r.supplier.organization}
          </h3>
          <p className="text-sm text-ink-muted">
            <Link href={`/app/listings/${r.listing.id}`} className="hover:text-emerald-600">{r.listing.name}</Link> · {r.listing.facility}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span><span className="text-ink-muted">Quantity </span><span className="font-semibold tabular">{tonnes(r.quantity_tonnes)}</span></span>
            {r.application && <span><span className="text-ink-muted">Application </span><span className="font-medium">{r.application}</span></span>}
            <span><span className="text-ink-muted">Listed price </span><span className="tabular">{inr(r.listing.price_per_tonne)}/t</span></span>
          </div>
          {r.message && (
            <p className="mt-3 flex gap-2 rounded-xl bg-paper p-3 text-sm"><MessageSquare className="mt-0.5 size-4 shrink-0 text-ink-muted" />{r.message}</p>
          )}
          {r.supplier_response && (
            <p className="mt-2 rounded-xl border border-emerald/20 bg-emerald-50/60 p-3 text-sm">
              <span className="font-semibold">Supplier response: </span>{r.supplier_response}
            </p>
          )}
          {isSupplier && (
            <p className="mt-2 text-xs text-ink-muted">Contact: {r.buyer.name} · {r.buyer.email}</p>
          )}
        </div>

        {s && s.delivered_cost_per_tonne != null && (
          <div className="w-full rounded-xl border border-line p-3.5 text-sm lg:w-64">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Buyer&apos;s estimate at request</p>
            <dl className="space-y-1">
              <div className="flex justify-between"><dt className="text-ink-muted">Road distance</dt><dd className="tabular">{km(s.road_distance_km)} · {duration(s.duration_min)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-muted">Freight @ ₹{s.freight_rate}/t/km</dt><dd className="tabular">{inr(s.freight_cost_per_tonne)}/t</dd></div>
              <div className="flex justify-between font-semibold"><dt>Delivered</dt><dd className="tabular">{inr(s.delivered_cost_per_tonne)}/t</dd></div>
              <div className="flex justify-between text-ink-muted"><dt>Total</dt><dd className="tabular">{shortInr(s.total_estimated_cost ?? 0)}</dd></div>
            </dl>
            <p className="mt-2 text-[10px] leading-snug text-ink-muted">Estimate only — demonstration freight assumption, not a logistics quotation.</p>
          </div>
        )}
      </div>

      {isSupplier && (r.status === "pending" || r.status === "accepted") && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <Textarea className="min-h-16" placeholder="Optional reply to the buyer (shared with them)…" value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {r.status === "pending" && (
              <>
                <Button size="sm" onClick={() => update("accepted")} loading={busy === "accepted"}><Check /> Accept</Button>
                <Button size="sm" variant="outline" onClick={() => update("rejected")} loading={busy === "rejected"}><X /> Reject</Button>
              </>
            )}
            {r.status === "accepted" && (
              <>
                <Button size="sm" variant="dark" onClick={() => update("completed")} loading={busy === "completed"}><CheckCheck /> Mark completed</Button>
                <Button size="sm" variant="ghost" onClick={() => update("rejected")} loading={busy === "rejected"}>Withdraw</Button>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function RequestsPage() {
  const { user } = useAuth();
  const isSupplier = user?.role === "supplier";
  const { data, error, loading, reload, setData } = useApi<ConnectionRequest[]>("/requests");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const list = (data ?? []).filter((r) => filter === "all" || r.status === filter);
  const counts = Object.fromEntries(FILTERS.map((f) => [f, (data ?? []).filter((r) => f === "all" || r.status === f).length]));

  return (
    <RoleGate roles={["buyer", "supplier"]}>
      <PageHeader
        eyebrow="Connection requests"
        title={isSupplier ? "Incoming quote requests" : "Your quote requests"}
        description={isSupplier ? "Respond to buyers interested in your by-products." : "Track quotation requests you've sent to suppliers."}
      />
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium capitalize transition", filter === f ? "bg-forest text-white" : "bg-white text-ink-muted ring-1 ring-line hover:text-ink")}
          >
            {f} <span className="ml-1 tabular opacity-70">{counts[f]}</span>
          </button>
        ))}
      </div>
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading ? (
        <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={isSupplier ? Inbox : Send}
          title={filter === "all" ? "No requests yet" : `No ${filter} requests`}
          description={isSupplier ? "When buyers request a quote for one of your listings it will appear here." : "Compare suppliers and click “Request a Quote” to start a conversation."}
          action={!isSupplier ? <Button asChild><Link href="/app/compare">Compare suppliers</Link></Button> : undefined}
        />
      ) : (
        <div className="space-y-4">
          {list.map((r) => (
            <RequestCard key={r.id} r={r} isSupplier={isSupplier} onChange={(u) => setData((data ?? []).map((x) => (x.id === u.id ? u : x)))} />
          ))}
        </div>
      )}
    </RoleGate>
  );
}

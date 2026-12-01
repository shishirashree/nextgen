"use client";

import { ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RoleGate } from "@/components/app-shell";
import { ReviewBadge } from "@/components/status";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { cn, REVIEW_LABEL, timeAgo, tonnes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Listing } from "@/lib/types";

const FILTERS = ["", "review_pending", "more_information_required", "lab_verification_recommended", "information_complete"];

function ReviewQueueInner() {
  const [status, setStatus] = useState("review_pending");
  const { data, error, loading, reload } = useApi<Listing[]>(`/review/listings${status ? `?review_status=${status}` : ""}`);
  return (
    <>
      <PageHeader eyebrow="Technical material review" title="Review queue" description="Inspect supplier-reported specifications, identify gaps and recommend verification. Reviews assess information completeness — never safety or regulatory approval." />
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setStatus(f)} className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium transition", status === f ? "bg-forest text-white" : "bg-white text-ink-muted ring-1 ring-line hover:text-ink")}>
            {f ? REVIEW_LABEL[f] : "All listings"}
          </button>
        ))}
      </div>
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : !data?.length ? (
        <EmptyState icon={ClipboardCheck} title="Nothing here" description="No listings with this review status." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-muted">
                <th className="p-4 font-semibold">Listing</th>
                <th className="p-4 font-semibold">Category</th>
                <th className="p-4 font-semibold">Quantity</th>
                <th className="p-4 font-semibold">Missing</th>
                <th className="p-4 font-semibold">Status</th>
                <th className="p-4 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0 hover:bg-paper">
                  <td className="p-4">
                    <Link href={`/app/review/${l.id}`} className="font-semibold hover:text-emerald-600">{l.name}</Link>
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">{l.facility.name} {l.is_demo && <DemoBadge />}</p>
                  </td>
                  <td className="p-4"><Badge tone="green">{l.category.name}</Badge></td>
                  <td className="p-4 tabular">{tonnes(l.quantity_tonnes)}</td>
                  <td className="p-4">
                    {l.missing_fields.length ? <span className="text-amber">{l.missing_fields.length} field{l.missing_fields.length > 1 ? "s" : ""}</span> : <span className="text-ink-muted">None</span>}
                  </td>
                  <td className="p-4"><ReviewBadge status={l.review_status} /></td>
                  <td className="p-4 text-ink-muted">{timeAgo(l.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

export default function ReviewQueue() {
  return (
    <RoleGate roles={["reviewer"]}>
      <ReviewQueueInner />
    </RoleGate>
  );
}

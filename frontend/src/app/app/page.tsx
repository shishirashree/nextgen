"use client";

import {
  ArrowRight,
  BadgeIndianRupee,
  Bookmark,
  ClipboardList,
  Clock,
  FileWarning,
  FlaskConical,
  Inbox,
  Layers,
  PackageCheck,
  Plus,
  Sparkles,
  Users,
  Weight,
} from "lucide-react";
import Link from "next/link";
import { HBar } from "@/components/charts";
import { RequestBadge, ReviewBadge } from "@/components/status";
import { StatCard } from "@/components/stat-card";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/states";
import { useAuth } from "@/lib/auth";
import { inr, km, REVIEW_LABEL, timeAgo, tonnes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { ConnectionRequest, EstimateSnapshot, Listing, Requirement } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Dash = any;

const DATA_NOTE = "Computed live from the platform database (demo records are illustrative).";

function RecentRequests({ items, perspective }: { items: ConnectionRequest[]; perspective: "buyer" | "supplier" }) {
  if (!items.length) return <EmptyState icon={Inbox} title="No connection requests yet" className="py-10" />;
  return (
    <ul className="divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {perspective === "supplier" ? r.buyer.organization : r.supplier.organization}
            </p>
            <p className="truncate text-xs text-ink-muted">
              {tonnes(r.quantity_tonnes)} · {r.listing.name} · {timeAgo(r.created_at)}
            </p>
          </div>
          <RequestBadge status={r.status} />
        </li>
      ))}
    </ul>
  );
}

function SupplierDash({ d }: { d: Dash }) {
  return (
    <>
      <PageHeader
        eyebrow="Supplier workspace"
        title="Your by-product portfolio"
        description="Track listings, buyer demand and incoming enquiries."
        actions={
          <Button asChild>
            <Link href="/app/listings/new"><Plus /> New listing</Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon={Layers} label="Active listings" value={d.stats.active_listings} />
        <StatCard icon={Weight} label="Total available quantity" value={tonnes(d.stats.total_quantity)} />
        <StatCard icon={Users} label="Potential buyer matches" value={d.stats.potential_buyer_matches} sub="Active buyer requirements your listings satisfy" />
        <StatCard icon={Inbox} label="Incoming requests" value={d.stats.incoming_requests} sub="Pending your response" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Available quantity by category</CardTitle>
            <CardDescription>Tonnes across active listings. {DATA_NOTE}</CardDescription>
          </CardHeader>
          <CardContent>
            {d.charts.quantity_by_category.length ? <HBar data={d.charts.quantity_by_category} unit="t" /> : <EmptyState title="No active listings" className="py-8" />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Potential buyers per listing</CardTitle>
            <CardDescription>Buyer requirements each listing currently passes all filters for.</CardDescription>
          </CardHeader>
          <CardContent>
            {d.charts.buyers_per_listing.length ? (
              <HBar data={d.charts.buyers_per_listing.map((x: any) => ({ name: x.name, value: x.potential_buyers }))} unit="buyers" />
            ) : (
              <EmptyState title="No listings yet" className="py-8" />
            )}
          </CardContent>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Recent enquiries</CardTitle>
            <CardDescription>Latest quotation requests from buyers</CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm"><Link href="/app/requests">View all <ArrowRight /></Link></Button>
        </CardHeader>
        <CardContent><RecentRequests items={d.recent_requests} perspective="supplier" /></CardContent>
      </Card>
    </>
  );
}

const LABEL_COLORS = {
  "Potential Match": "#16A36A",
  "Requires Technical Verification": "#B7791F",
  "Insufficient Information": "#C2410C",
};

function BuyerDash({ d }: { d: Dash }) {
  const lowest: (EstimateSnapshot & { supplier?: string }) | null = d.stats.lowest_delivered;
  return (
    <>
      <PageHeader
        eyebrow="Buyer workspace"
        title="Sourcing overview"
        description="Your material requirements, matched suppliers and quotations in one place."
        actions={
          <Button asChild>
            <Link href="/app/discover"><Plus /> New requirement</Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard accent icon={ClipboardList} label="Active requirements" value={d.stats.active_requirements} />
        <StatCard icon={Sparkles} label="Potential suppliers found" value={d.stats.potential_suppliers} />
        <StatCard icon={Bookmark} label="Saved suppliers" value={d.stats.saved_suppliers} />
        <StatCard
          icon={BadgeIndianRupee}
          label="Lowest est. delivered cost"
          value={lowest ? `${inr(lowest.delivered_cost_per_tonne)}/t` : "—"}
          sub={lowest ? `${lowest.supplier ?? "Quoted supplier"} · ${km(lowest.road_distance_km)}` : "Request a quote from Compare to record one"}
        />
        <StatCard icon={Clock} label="Pending quote requests" value={d.stats.pending_quotes} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Your requirements</CardTitle>
              <CardDescription>Open one to see ranked potential matches</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {d.requirements.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No requirements yet"
                description="Tell us what material you need and we'll find potential suppliers nearby."
                action={<Button asChild><Link href="/app/discover">Post a requirement</Link></Button>}
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-line">
                {d.requirements.map((r: Requirement) => (
                  <li key={r.id}>
                    <Link href={`/app/matches?req=${r.id}`} className="-mx-2 flex items-center gap-4 rounded-xl px-2 py-3 transition hover:bg-mist/50">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                        <PackageCheck className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {r.material_text} · {tonnes(r.quantity_tonnes)}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {r.location_name} · within {r.radius_km} km{r.max_price_per_tonne ? ` · ≤ ${inr(r.max_price_per_tonne)}/t` : ""}
                        </p>
                      </div>
                      <span className="text-right">
                        <span className="block font-display text-lg font-bold tabular">{r.match_count}</span>
                        <span className="block text-[11px] text-ink-muted">matches</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Match confidence</CardTitle>
            <CardDescription>Potential matches across active requirements, by label.</CardDescription>
          </CardHeader>
          <CardContent>
            {d.charts.match_labels.length ? (
              <HBar data={d.charts.match_labels} unit="matches" colors={LABEL_COLORS} />
            ) : (
              <EmptyState title="No matches yet" className="py-8" />
            )}
            <p className="mt-2 text-xs text-ink-muted">Labels are preliminary. No match certifies compatibility, safety or compliance.</p>
          </CardContent>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Quote requests</CardTitle>
            <CardDescription>Track supplier responses</CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm"><Link href="/app/requests">View all <ArrowRight /></Link></Button>
        </CardHeader>
        <CardContent><RecentRequests items={d.recent_requests} perspective="buyer" /></CardContent>
      </Card>
    </>
  );
}

const REVIEW_COLORS: Record<string, string> = {
  [REVIEW_LABEL.review_pending]: "#5b6763",
  [REVIEW_LABEL.information_complete]: "#16A36A",
  [REVIEW_LABEL.more_information_required]: "#B7791F",
  [REVIEW_LABEL.lab_verification_recommended]: "#2563A8",
};

function ReviewerDash({ d }: { d: Dash }) {
  return (
    <>
      <PageHeader eyebrow="Technical review desk" title="Material review overview" description="Identify gaps in supplier technical data before buyers rely on it." actions={<Button asChild><Link href="/app/review">Open review queue <ArrowRight /></Link></Button>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon={Clock} label="Awaiting review" value={d.stats.pending_review} sub={`of ${d.stats.total_listings} listings`} />
        <StatCard icon={FileWarning} label="More information required" value={d.stats.more_info_required} />
        <StatCard icon={FlaskConical} label="Lab verification recommended" value={d.stats.lab_recommended} />
        <StatCard icon={PackageCheck} label="Information complete" value={d.stats.complete} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Review status</CardTitle><CardDescription>{DATA_NOTE}</CardDescription></CardHeader>
          <CardContent>
            <HBar data={d.charts.review_status.map((x: any) => ({ name: REVIEW_LABEL[x.name], value: x.value }))} unit="listings" colors={REVIEW_COLORS} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Most common information gaps</CardTitle><CardDescription>Fields missing across all listings</CardDescription></CardHeader>
          <CardContent><HBar data={d.charts.common_gaps} unit="listings" /></CardContent>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader><CardTitle>Next in queue</CardTitle></CardHeader>
        <CardContent>
          {d.queue.length === 0 ? (
            <EmptyState title="Queue is clear" className="py-8" />
          ) : (
            <ul className="divide-y divide-line">
              {d.queue.map((l: Listing) => (
                <li key={l.id}>
                  <Link href={`/app/review/${l.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 hover:bg-mist/50">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm font-semibold">{l.name} {l.is_demo && <DemoBadge />}</p>
                      <p className="truncate text-xs text-ink-muted">{l.facility.name} · {l.missing_fields.length} missing fields</p>
                    </div>
                    <ReviewBadge status={l.review_status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function Overview() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<Dash>("/dashboard");
  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !user) return null;
  if (data.role === "supplier") return <SupplierDash d={data} />;
  if (data.role === "buyer") return <BuyerDash d={data} />;
  return <ReviewerDash d={data} />;
}

"use client";

import { ArrowRight, Bell, Boxes, ClipboardList, Handshake, MessageSquare, Recycle, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { EnquiryStatusBadge } from "@/components/deal-status";
import { ErrorMessage } from "@/components/states";
import { KpiCard, Skeleton } from "@/components/ui";
import { dateTime } from "@/lib/format";
import type {
  AlertsResult,
  BuyerRequirement,
  EnquirySummary,
  FlowsResult,
  LocalResourcesResult,
  NearbyBuyersResult,
  SupplierListing,
} from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Loaded<T> = { data: T | null; error: string | null; loading: boolean };

function kpiValue<T>(q: Loaded<T>, pick: (d: T) => React.ReactNode): React.ReactNode {
  if (q.loading) return <Skeleton className="h-9 w-16" />;
  if (q.error || q.data === null) return <span className="text-base font-medium text-slate-500">Could not load</span>;
  return pick(q.data);
}

const OPEN: EnquirySummary["status"][] = ["enquiry", "quote", "sample_test", "terms_agreed"];

function tonnes(v: string): string {
  return `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 1 })} t`;
}

/* ---------- Next best action ---------- */

interface Action {
  title: string;
  text: string;
  href: string;
  cta: string;
  icon: LucideIcon;
}

function NextAction({ action, loading }: { action: Action | null; loading: boolean }) {
  return (
    <section aria-labelledby="next-action" className="relative overflow-hidden rounded-card bg-brand-700 p-6 text-white shadow-soft">
      <Recycle aria-hidden className="absolute -right-6 -top-6 h-32 w-32 text-white/10" />
      <p id="next-action" className="text-xs font-semibold uppercase tracking-wider text-brand-100">
        Next best action
      </p>
      {loading || !action ? (
        <div className="mt-3 space-y-2" role="status">
          <span className="sr-only">Working out your next step…</span>
          <Skeleton className="h-6 w-2/3 bg-white/20" />
          <Skeleton className="h-4 w-1/2 bg-white/20" />
        </div>
      ) : (
        <>
          <h2 className="mt-2 flex items-center gap-2 text-xl font-semibold">
            <action.icon aria-hidden className="h-5 w-5 text-accent-200" />
            {action.title}
          </h2>
          <p className="mt-1 max-w-prose text-sm text-brand-50">{action.text}</p>
          <Link href={action.href} className="mt-4 inline-flex items-center gap-2 rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm hover:bg-accent-400">
            {action.cta} <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </>
      )}
    </section>
  );
}

/* ---------- Recent activity ---------- */

interface Activity {
  key: string;
  when: string;
  title: React.ReactNode;
  detail: string;
  href: string;
  icon: LucideIcon;
}

function RecentActivity({ enquiries, alerts }: { enquiries: Loaded<EnquirySummary[]>; alerts: Loaded<AlertsResult> }) {
  const items: Activity[] = [
    ...(enquiries.data ?? []).map((e) => ({
      key: `e${e.id}`,
      when: e.last_message_at ?? e.created_at,
      title: (
        <span className="flex flex-wrap items-center gap-2">
          {e.other_company} · {e.material_name} <EnquiryStatusBadge status={e.status} />
        </span>
      ),
      detail: e.last_message ?? "Deal room opened",
      href: `/deals/${e.id}`,
      icon: MessageSquare,
    })),
    ...(alerts.data?.alerts ?? []).map((a) => ({ key: `a${a.id}`, when: a.created_at, title: a.title, detail: a.detail, href: a.link, icon: Bell })),
  ]
    .sort((a, b) => b.when.localeCompare(a.when))
    .slice(0, 6);

  return (
    <section aria-labelledby="recent" className="rounded-card border border-line bg-white shadow-soft">
      <h2 id="recent" className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">
        Recent activity
      </h2>
      {(enquiries.loading || alerts.loading) && (
        <div className="space-y-3 p-5" role="status">
          <span className="sr-only">Loading recent activity…</span>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      )}
      {enquiries.error && (
        <div className="p-5">
          <ErrorMessage message={enquiries.error} />
        </div>
      )}
      {!enquiries.loading && !alerts.loading && !enquiries.error && items.length === 0 && (
        <p className="p-5 text-sm text-slate-600">Nothing yet. Enquiries, messages and match alerts will show up here.</p>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {items.map((a) => (
            <li key={a.key}>
              <Link href={a.href} className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <a.icon aria-hidden className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{a.title}</span>
                  <span className="block truncate text-sm text-slate-600">{a.detail}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-500">{dateTime(a.when)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- Supplier ---------- */

export function SupplierOverviewPanel({ simple }: { simple: boolean }) {
  const listings = useApi<SupplierListing[]>("/listings");
  const nearby = useApi<NearbyBuyersResult>("/supplier/nearby-buyers");
  const enquiries = useApi<EnquirySummary[]>("/enquiries");
  const flows = useApi<FlowsResult>("/symbiosis-map");
  const alerts = useApi<AlertsResult>("/alerts");

  const active = listings.data?.filter((l) => l.status === "active") ?? [];
  const unread = enquiries.data?.find((e) => e.unread_count > 0);
  const ready = !listings.loading && !enquiries.loading && !nearby.loading;
  let action: Action | null = null;
  if (ready) {
    if (active.length === 0) {
      action = simple
        ? { title: "Add your crop residue", text: "Takes about a minute, in English, ಕನ್ನಡ or हिन्दी. No lab report needed to start.", href: "/supplier/listings/simple", cta: "Add crop residue", icon: Boxes }
        : { title: "List your first by-product", text: "Upload an SDS or test report and we pre-fill the form for you to check.", href: "/supplier/listings/new", cta: "Add by-product", icon: Boxes };
    } else if (unread) {
      action = { title: `Reply to ${unread.other_company}`, text: `${unread.unread_count} unread about ${unread.material_name}.`, href: `/deals/${unread.id}`, cta: "Open deal room", icon: MessageSquare };
    } else if ((nearby.data?.buyers.length ?? 0) > 0) {
      action = { title: `${nearby.data!.buyers.length} buyers nearby need materials like yours`, text: "See who they are and how far away.", href: "/supplier?tab=nearby", cta: "See nearby buyers", icon: Sparkles };
    } else {
      action = { title: "Explore reuse ideas", text: `Documented reuse ideas for ${active[0].material_name}, with companies in those industries nearby.`, href: `/supplier/listings/${active[0].id}#reuse-ideas`, cta: "See reuse ideas", icon: Recycle };
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Active listings" icon={Boxes} href="/supplier?tab=listings" value={kpiValue(listings, (d) => d.filter((l) => l.status === "active").length)} hint="Visible to buyers" />
        <KpiCard label="Nearby buyers" icon={Sparkles} href="/supplier?tab=nearby" value={kpiValue(nearby, (d) => d.buyers.length)} hint="Open needs matching your listings" />
        <KpiCard label="Open deals" icon={Handshake} href="/supplier?tab=enquiries" value={kpiValue(enquiries, (d) => d.filter((e) => OPEN.includes(e.status)).length)} hint="Enquiries not yet delivered" />
        <KpiCard label="Tonnes reused" icon={Recycle} href="/map" value={kpiValue(flows, (d) => tonnes(d.totals.delivered))} hint="Delivered through SymbioMatch" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <NextAction action={action} loading={!ready} />
        <RecentActivity enquiries={enquiries} alerts={alerts} />
      </div>
    </div>
  );
}

/* ---------- Buyer ---------- */

export function BuyerOverviewPanel({ facilityId }: { facilityId: number | null }) {
  const requirements = useApi<BuyerRequirement[]>("/requirements");
  const local = useApi<LocalResourcesResult>(facilityId === null ? null : `/facilities/${facilityId}/local-resources`);
  const enquiries = useApi<EnquirySummary[]>("/enquiries");
  const flows = useApi<FlowsResult>("/symbiosis-map");
  const alerts = useApi<AlertsResult>("/alerts");

  const open = requirements.data?.filter((r) => r.status === "open") ?? [];
  const unread = enquiries.data?.find((e) => e.unread_count > 0);
  const ready = !requirements.loading && !enquiries.loading;
  let action: Action | null = null;
  if (ready) {
    if (open.length === 0) {
      action = { title: "Post what you need", text: "Tell us the material, tonnes per month and any required ranges. We find suppliers near you.", href: "/buyer/requirements/new", cta: "Post a need", icon: ClipboardList };
    } else if (unread) {
      action = { title: `Reply to ${unread.other_company}`, text: `${unread.unread_count} unread about ${unread.material_name}.`, href: `/deals/${unread.id}`, cta: "Open deal room", icon: MessageSquare };
    } else {
      const r = open[0];
      action = { title: `See matches for ${r.material_name ?? r.category}`, text: "Ranked by fit, with road distance and delivered cost per tonne.", href: `/buyer/requirements/${r.id}/matches`, cta: "View matches", icon: Sparkles };
    }
  }
  const localCount = facilityId === null ? { data: null, error: "No facility location", loading: false } : local;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Open needs" icon={ClipboardList} href="/buyer?tab=requirements" value={kpiValue(requirements, (d) => d.filter((r) => r.status === "open").length)} hint="Requirements suppliers can see" />
        <KpiCard
          label="By-products nearby"
          icon={Sparkles}
          href="/buyer?tab=local"
          value={kpiValue(localCount, (d) => d.groups.reduce((n, g) => n + g.listings, 0))}
          hint={local.data ? `Listings within ${local.data.radius_km} km` : "Listings near your facility"}
        />
        <KpiCard label="Open deals" icon={Handshake} href="/buyer?tab=enquiries" value={kpiValue(enquiries, (d) => d.filter((e) => OPEN.includes(e.status)).length)} hint="Enquiries not yet delivered" />
        <KpiCard label="Tonnes reused" icon={Recycle} href="/map" value={kpiValue(flows, (d) => tonnes(d.totals.delivered))} hint="Delivered through SymbioMatch" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <NextAction action={action} loading={!ready} />
        <RecentActivity enquiries={enquiries} alerts={alerts} />
      </div>
    </div>
  );
}

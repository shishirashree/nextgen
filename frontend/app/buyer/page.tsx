"use client";

import { ArrowRight, ClipboardList, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { DealList, EnquiryList } from "@/components/deal-lists";
import { FacilityCard } from "@/components/facility-card";
import { LocalResources } from "@/components/local-resources";
import { BuyerOverviewPanel } from "@/components/overview";
import { RequirementCard, requirementTitle } from "@/components/requirement-card";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { MaterialChip, SkeletonCards, btn } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import { tonnesPerMonth } from "@/lib/format";
import type { BuyerOverview, BuyerRequirement } from "@/lib/types";

function useRequirements() {
  return useApi<BuyerRequirement[]>("/requirements");
}

function MyRequirements() {
  const { data, error, loading, reload } = useRequirements();
  if (loading) return <Loading label="Loading your requirements…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load your requirements."} onRetry={reload} />;
  if (data.length === 0) {
    return (
      <Empty title="No requirements yet" icon={ClipboardList} action={{ href: "/buyer/requirements/new", label: "Post a need" }}>
        Post a need to find suppliers of the material near you.
      </Empty>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {data.map((r) => (
        <RequirementCard key={r.id} r={r} />
      ))}
    </div>
  );
}

function MatchesTab() {
  const { data, error, loading, reload } = useRequirements();
  if (loading) return <SkeletonCards label="Loading your requirements…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load your requirements."} onRetry={reload} />;
  const open = data.filter((r) => r.status === "open");
  if (open.length === 0) {
    return (
      <Empty title="No open requirements" icon={Sparkles} action={{ href: "/buyer/requirements/new", label: "Post a need" }}>
        Post a need to see potential suppliers for it. Companies must verify technical suitability.
      </Empty>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {open.map((r) => (
        <Link
          key={r.id}
          href={`/buyer/requirements/${r.id}/matches`}
          className="group flex flex-col rounded-card border border-slate-200 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
        >
          <MaterialChip category={r.category} />
          <span className="mt-3 font-semibold text-slate-900">{requirementTitle(r)}</span>
          <span className="mt-0.5 text-sm text-slate-600">
            {tonnesPerMonth(r.quantity_tonnes_per_month)} · {r.facility_name}
          </span>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
            View matches <ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </span>
        </Link>
      ))}
    </div>
  );
}

function BuyerDashboard() {
  const { data, error, loading, reload } = useApi<BuyerOverview>("/buyer/overview");
  if (loading) return <SkeletonCards count={4} label="Loading your dashboard…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load dashboard."} onRetry={reload} />;

  return (
    <DashboardShell
      title="Buyer dashboard"
      subtitle={`${data.company.name}${data.company.city ? ` · ${data.company.city}` : ""}`}
      actions={
        <Link href="/buyer/requirements/new" className={btn.primary}>
          <Plus aria-hidden className="h-4 w-4" /> Post a need
        </Link>
      }
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: <BuyerOverviewPanel facilityId={data.facility?.id ?? null} />,
        },
        {
          id: "requirements",
          label: "My requirements",
          count: data.requirements,
          content: (
            <div className="space-y-6">
              <FacilityCard company={data.company} facility={data.facility} />
              <MyRequirements />
            </div>
          ),
        },
        {
          id: "matches",
          label: "Matches",
          content: <MatchesTab />,
        },
        {
          id: "local",
          label: "Local resources",
          content: <LocalResources />,
        },
        {
          id: "enquiries",
          label: "Enquiries",
          count: data.enquiries,
          content: <EnquiryList emptyText="Use “Request quote” on a match to open a deal room with a supplier." />,
        },
        {
          id: "deals",
          label: "Deals",
          count: data.deals,
          content: <DealList emptyText="Create a deal summary in a deal room once a supplier's quote is accepted." />,
        },
      ]}
    />
  );
}

export default function BuyerPage() {
  return (
    <Suspense>
      <BuyerDashboard />
    </Suspense>
  );
}

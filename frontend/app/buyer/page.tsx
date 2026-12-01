"use client";

import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FacilityCard } from "@/components/facility-card";
import { RequirementCard, requirementTitle } from "@/components/requirement-card";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { useApi } from "@/lib/use-api";
import type { BuyerOverview, BuyerRequirement } from "@/lib/types";

function useRequirements() {
  return useApi<BuyerRequirement[]>("/requirements");
}

function MyRequirements() {
  const { data, error, loading, reload } = useRequirements();
  if (loading) return <Loading label="Loading your requirements…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load your requirements."} onRetry={reload} />;
  if (data.length === 0) return <Empty title="No requirements yet">Post a need to find suppliers of the material near you.</Empty>;
  return (
    <div className="space-y-3">
      {data.map((r) => (
        <RequirementCard key={r.id} r={r} />
      ))}
    </div>
  );
}

function MatchesTab() {
  const { data, error, loading, reload } = useRequirements();
  if (loading) return <Loading label="Loading your requirements…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load your requirements."} onRetry={reload} />;
  const open = data.filter((r) => r.status === "open");
  if (open.length === 0) return <Empty title="No open requirements">Post a need to see potential suppliers for it. Companies must verify technical suitability.</Empty>;
  return (
    <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
      {open.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 p-4 text-sm">
          <span>
            <span className="font-medium text-gray-900">{requirementTitle(r)}</span> <span className="text-gray-500">· {r.facility_name}</span>
          </span>
          <Link href={`/buyer/requirements/${r.id}/matches`} className="font-medium text-emerald-700 underline">
            View matches
          </Link>
        </li>
      ))}
    </ul>
  );
}

function BuyerDashboard() {
  const { data, error, loading, reload } = useApi<BuyerOverview>("/buyer/overview");
  if (loading) return <Loading label="Loading your dashboard…" />;
  if (error || !data) return <div className="mx-auto max-w-6xl p-8"><ErrorMessage message={error ?? "Could not load dashboard."} onRetry={reload} /></div>;

  return (
    <DashboardShell
      title="Buyer dashboard"
      subtitle={`${data.company.name}${data.company.city ? ` · ${data.company.city}` : ""}`}
      tabs={[
        {
          id: "requirements",
          label: "My Requirements",
          count: data.requirements,
          content: (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <FacilityCard company={data.company} facility={data.facility} />
                <Link href="/buyer/requirements/new" className="rounded-md bg-emerald-600 px-5 py-2.5 font-medium text-white hover:bg-emerald-700">
                  Post a need
                </Link>
              </div>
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
          id: "enquiries",
          label: "Enquiries",
          count: data.enquiries,
          content:
            data.enquiries === 0 ? (
              <Empty title="No enquiries yet">Enquiries you send to suppliers will appear here.</Empty>
            ) : (
              <p className="text-sm text-gray-700">
                You have sent {data.enquiries} quote {data.enquiries === 1 ? "request" : "requests"}. Each one shows as “Quote requested” on the
                Matches page of its requirement.
              </p>
            ),
        },
        {
          id: "deals",
          label: "Deals",
          count: data.deals,
          content: data.deals === 0 && <Empty title="No deals yet">Deals agreed with suppliers will appear here.</Empty>,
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

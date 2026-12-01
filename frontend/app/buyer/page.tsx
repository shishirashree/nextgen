"use client";

import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FacilityCard } from "@/components/facility-card";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { useApi } from "@/lib/use-api";
import type { BuyerOverview } from "@/lib/types";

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
              <FacilityCard company={data.company} facility={data.facility} />
              <Link href="/buyer/extract" className="inline-block rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
                Read a requirement spec
              </Link>
              {data.requirements === 0 && <Empty title="No requirements yet">Materials you post that you need will appear here.</Empty>}
            </div>
          ),
        },
        {
          id: "matches",
          label: "Matches",
          content: <Empty title="No matches yet">Potential suppliers for your requirements will appear here. Companies must verify technical suitability.</Empty>,
        },
        {
          id: "enquiries",
          label: "Enquiries",
          count: data.enquiries,
          content: data.enquiries === 0 && <Empty title="No enquiries yet">Enquiries you send to suppliers will appear here.</Empty>,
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

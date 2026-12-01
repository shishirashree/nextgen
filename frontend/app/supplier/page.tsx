"use client";

import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FacilityCard } from "@/components/facility-card";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { useApi } from "@/lib/use-api";
import type { SupplierOverview } from "@/lib/types";

function SupplierDashboard() {
  const { data, error, loading, reload } = useApi<SupplierOverview>("/supplier/overview");
  if (loading) return <Loading label="Loading your dashboard…" />;
  if (error || !data) return <div className="mx-auto max-w-6xl p-8"><ErrorMessage message={error ?? "Could not load dashboard."} onRetry={reload} /></div>;

  return (
    <DashboardShell
      title="Supplier dashboard"
      subtitle={`${data.company.name}${data.company.city ? ` · ${data.company.city}` : ""}`}
      tabs={[
        {
          id: "listings",
          label: "My Listings",
          count: data.listings,
          content: (
            <div className="space-y-4">
              <FacilityCard company={data.company} facility={data.facility} />
              <Link href="/supplier/extract" className="inline-block rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
                Read an SDS or test report
              </Link>
              {data.listings === 0 && (
                <Empty title="No listings yet">
                  By-products you list from this facility will appear here. Is your company already in public records?{" "}
                  <Link href="/profile" className="font-medium text-emerald-700 underline">
                    Find and claim its profile
                  </Link>
                </Empty>
              )}
            </div>
          ),
        },
        {
          id: "enquiries",
          label: "Enquiries",
          count: data.enquiries,
          content: data.enquiries === 0 && <Empty title="No enquiries yet">When a buyer asks about one of your listings, the enquiry will appear here.</Empty>,
        },
        {
          id: "nearby",
          label: "Nearby Buyers",
          content: <Empty title="No nearby buyers to show">Buyers with open requirements near your facility will appear here once you have a listing.</Empty>,
        },
        {
          id: "deals",
          label: "Deals",
          count: data.deals,
          content: data.deals === 0 && <Empty title="No deals yet">Deals agreed with buyers will appear here.</Empty>,
        },
      ]}
    />
  );
}

export default function SupplierPage() {
  return (
    <Suspense>
      <SupplierDashboard />
    </Suspense>
  );
}

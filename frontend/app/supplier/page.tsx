"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { DealList, EnquiryList } from "@/components/deal-lists";
import { FacilityCard } from "@/components/facility-card";
import { ListingCard } from "@/components/listing-card";
import { NearbyBuyers } from "@/components/nearby-buyers";
import { CallbackButton } from "@/components/callback-button";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { useApi } from "@/lib/use-api";
import type { SupplierListing, SupplierOverview } from "@/lib/types";

function MyListings() {
  const { data, error, loading, reload } = useApi<SupplierListing[]>("/listings");
  const [listings, setListings] = useState<SupplierListing[]>([]);
  const saved = Number(useSearchParams().get("saved"));
  useEffect(() => setListings(data ?? []), [data]);

  if (loading) return <Loading label="Loading your listings…" />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (listings.length === 0) {
    return (
      <Empty title="No listings yet">
        Add a by-product to let nearby buyers find it. Is your company already in public records?{" "}
        <Link href="/profile" className="font-medium text-emerald-700 underline">
          Find and claim its profile
        </Link>
      </Empty>
    );
  }
  return (
    <div className="space-y-3">
      {saved > 0 && listings.some((l) => l.id === saved) && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
          Listing saved.
        </p>
      )}
      {listings.map((l) => (
        <ListingCard key={l.id} listing={l} highlight={l.id === saved} onChange={(u) => setListings(listings.map((x) => (x.id === u.id ? u : x)))} />
      ))}
    </div>
  );
}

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
              <div className="flex flex-wrap items-start justify-between gap-4">
                <FacilityCard company={data.company} facility={data.facility} />
                {data.company.producer_scale === "micro_rural" ? (
                  <div className="flex flex-col items-end gap-1">
                    <Link href="/supplier/listings/simple" className="rounded-lg bg-emerald-600 px-6 py-3 text-lg font-semibold text-white hover:bg-emerald-700">
                      Add crop residue · ಸೇರಿಸಿ · जोड़ें
                    </Link>
                    <Link href="/supplier/listings/new" className="text-sm text-emerald-700 underline">
                      Full form (with lab report)
                    </Link>
                    <div className="mt-2 w-full">
                      <CallbackButton variant="big" />
                    </div>
                  </div>
                ) : (
                  <Link href="/supplier/listings/new" className="rounded-md bg-emerald-600 px-5 py-2.5 font-medium text-white hover:bg-emerald-700">
                    Add by-product
                  </Link>
                )}
              </div>
              <MyListings />
            </div>
          ),
        },
        {
          id: "enquiries",
          label: "Enquiries",
          count: data.enquiries,
          content: <EnquiryList emptyText="When a buyer asks about one of your listings, the enquiry will appear here." />,
        },
        {
          id: "nearby",
          label: "Nearby Buyers",
          content: <NearbyBuyers />,
        },
        {
          id: "deals",
          label: "Deals",
          count: data.deals,
          content: <DealList emptyText="Create a deal summary in a deal room once the buyer accepts your quote." />,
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

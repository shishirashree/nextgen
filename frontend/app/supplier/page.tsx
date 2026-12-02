"use client";

import { Boxes, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CallbackButton } from "@/components/callback-button";
import { DashboardShell } from "@/components/dashboard-shell";
import { DealList, EnquiryList } from "@/components/deal-lists";
import { FacilityCard } from "@/components/facility-card";
import { ListingCard } from "@/components/listing-card";
import { NearbyBuyers } from "@/components/nearby-buyers";
import { SupplierOverviewPanel } from "@/components/overview";
import { Empty, ErrorMessage } from "@/components/states";
import { Pill, SkeletonCards, btn } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import type { ListingStatus, SupplierListing, SupplierOverview } from "@/lib/types";

type Filter = "all" | ListingStatus;
type Sort = "newest" | "quantity" | "title";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "closed", label: "Closed" },
];

function sortListings(list: SupplierListing[], sort: Sort): SupplierListing[] {
  const out = [...list];
  if (sort === "title") out.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === "quantity") out.sort((a, b) => Number(b.quantity_tonnes_per_month ?? -1) - Number(a.quantity_tonnes_per_month ?? -1));
  else out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return out;
}

function MyListings({ addHref }: { addHref: string }) {
  const { data, error, loading, reload } = useApi<SupplierListing[]>("/listings");
  const [listings, setListings] = useState<SupplierListing[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const saved = Number(useSearchParams().get("saved"));
  useEffect(() => setListings(data ?? []), [data]);

  if (loading) return <SkeletonCards label="Loading your listings…" />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (listings.length === 0) {
    return (
      <Empty title="No listings yet" icon={Boxes} action={{ href: addHref, label: "Add your first by-product" }}>
        Add a by-product to let nearby buyers find it. Is your company already in public records?{" "}
        <Link href="/profile" className="font-medium text-brand-700 underline">
          Find and claim its profile
        </Link>
      </Empty>
    );
  }
  const shown = sortListings(filter === "all" ? listings : listings.filter((l) => l.status === filter), sort);
  return (
    <div className="space-y-4">
      {saved > 0 && listings.some((l) => l.id === saved) && (
        <p className="rounded-card border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="status">
          Listing saved.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter listings by status">
          {FILTERS.map((f) => (
            <Pill key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Pill>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800">
            <option value="newest">Newest first</option>
            <option value="quantity">Largest quantity</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">No {filter} listings.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((l) => (
            <ListingCard key={l.id} listing={l} highlight={l.id === saved} onChange={(u) => setListings(listings.map((x) => (x.id === u.id ? u : x)))} />
          ))}
        </div>
      )}
    </div>
  );
}

function SupplierDashboard() {
  const { data, error, loading, reload } = useApi<SupplierOverview>("/supplier/overview");
  if (loading) return <SkeletonCards count={4} label="Loading your dashboard…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load dashboard."} onRetry={reload} />;

  const simple = data.company.producer_scale === "micro_rural";
  const addHref = simple ? "/supplier/listings/simple" : "/supplier/listings/new";
  const add = simple ? (
    <Link href={addHref} className={`${btn.primary} px-6 py-3 text-base`}>
      <Plus aria-hidden className="h-5 w-5" /> Add crop residue · ಸೇರಿಸಿ · जोड़ें
    </Link>
  ) : (
    <Link href={addHref} className={btn.primary}>
      <Plus aria-hidden className="h-4 w-4" /> Add by-product
    </Link>
  );

  return (
    <DashboardShell
      title="Supplier dashboard"
      subtitle={`${data.company.name}${data.company.city ? ` · ${data.company.city}` : ""}`}
      actions={add}
      tabs={[
        {
          id: "overview",
          label: "Overview",
          content: (
            <div className="space-y-6">
              {simple && (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Link href="/supplier/listings/new" className="text-sm text-brand-700 underline">
                    Full form (with lab report)
                  </Link>
                  <div className="sm:ml-auto sm:w-80">
                    <CallbackButton variant="big" />
                  </div>
                </div>
              )}
              <SupplierOverviewPanel simple={simple} />
            </div>
          ),
        },
        {
          id: "listings",
          label: "My listings",
          count: data.listings,
          content: (
            <div className="space-y-6">
              <FacilityCard company={data.company} facility={data.facility} />
              <MyListings addHref={addHref} />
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
          label: "Nearby buyers",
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

"use client";

import Link from "next/link";
import { useState } from "react";
import { HazardBadge, NoLabReportBadge, StatusBadge } from "@/components/badges";
import { SourceLink } from "@/components/source-link";
import { api, API_URL } from "@/lib/api";
import { monthList, rupeesPerTonne, tonnesPerMonth } from "@/lib/format";
import type { SupplierListing, SupplierStatus } from "@/lib/types";

const NEXT_STEP: Record<SupplierListing["status"], { status: SupplierStatus; label: string } | null> = {
  unclaimed_public: null,
  draft: { status: "active", label: "Publish" },
  active: { status: "closed", label: "Close" },
  closed: { status: "active", label: "Reopen" },
};

export function ListingCard({ listing, highlight, onChange }: { listing: SupplierListing; highlight?: boolean; onChange: (l: SupplierListing) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = NEXT_STEP[listing.status];

  const move = async (status: SupplierStatus) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<SupplierListing>(`/listings/${listing.id}/status`, { method: "PATCH", body: { status } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const components = listing.composition.map((c) => c.component).join(", ");

  return (
    <article className={`rounded-lg border p-4 ${highlight ? "border-emerald-500 ring-1 ring-emerald-500" : "border-gray-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-gray-900">{listing.title}</h3>
            <StatusBadge status={listing.status} />
            {listing.is_hazardous && <HazardBadge />}
            {listing.no_lab_report && <NoLabReportBadge />}
          </div>
          <p className="text-sm text-gray-600">
            {listing.material_name} ({listing.material_category}) · {listing.facility_name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {next && (
            <button onClick={() => move(next.status)} disabled={busy} className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-60">
              {busy ? "Saving…" : next.label}
            </button>
          )}
          <Link href={`/supplier/listings/${listing.id}`} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Edit
          </Link>
        </div>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-gray-500">Quantity</dt>
          <dd className="text-gray-900">{tonnesPerMonth(listing.quantity_tonnes_per_month)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Price</dt>
          <dd className="text-gray-900">{rupeesPerTonne(listing.price_per_tonne)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Composition</dt>
          <dd className="truncate text-gray-900">{components || listing.composition_notes || "Not provided"}</dd>
        </div>
        {listing.available_months !== null && (
          <div>
            <dt className="text-gray-500">Available</dt>
            <dd className="text-gray-900">{monthList(listing.available_months)}</dd>
          </div>
        )}
      </dl>
      <div className="mt-2 flex flex-wrap gap-4 text-xs">
        {listing.has_document && (
          <a href={`${API_URL}/listings/${listing.id}/document`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">
            View document
          </a>
        )}
        {listing.has_photo && (
          <a href={`${API_URL}/listings/${listing.id}/photo`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">
            View photo
          </a>
        )}
        <Link href={`/supplier/listings/${listing.id}#reuse-ideas`} className="text-emerald-700 underline">
          Reuse ideas
        </Link>
        {listing.extraction_id !== null && <span className="text-gray-500">Values checked from an uploaded document</span>}
        {listing.source && <SourceLink source={listing.source} />}
      </div>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

"use client";

import { FileText, Image as ImageIcon, Lightbulb } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { HazardBadge, NoLabReportBadge, StatusBadge } from "@/components/badges";
import { SourceLink } from "@/components/source-link";
import { useToast } from "@/components/toast";
import { MaterialBanner, MaterialChip, btn } from "@/components/ui";
import { api, API_URL } from "@/lib/api";
import { monthList, NOT_PROVIDED, tonnesPerMonth } from "@/lib/format";
import type { SupplierListing, SupplierStatus } from "@/lib/types";

const NEXT_STEP: Record<SupplierListing["status"], { status: SupplierStatus; label: string; done: string } | null> = {
  unclaimed_public: null,
  draft: { status: "active", label: "Publish", done: "Listing published" },
  active: { status: "closed", label: "Close", done: "Listing closed" },
  closed: { status: "active", label: "Reopen", done: "Listing reopened" },
};

/** The supplier's own listing as a discovery card: colour banner, chips, big price, actions. */
export function ListingCard({ listing, highlight, onChange }: { listing: SupplierListing; highlight?: boolean; onChange: (l: SupplierListing) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const next = NEXT_STEP[listing.status];

  const move = async (status: SupplierStatus, done: string) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<SupplierListing>(`/listings/${listing.id}/status`, { method: "PATCH", body: { status } }));
      toast(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const components = listing.composition.map((c) => c.component).join(", ");

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-card border bg-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift ${
        highlight ? "border-brand-500 ring-2 ring-brand-500" : "border-slate-200"
      }`}
    >
      <MaterialBanner category={listing.material_category} hazardous={listing.is_hazardous}>
        <StatusBadge status={listing.status} />
      </MaterialBanner>
      <div className="flex flex-1 flex-col p-4">
        <h2 className="font-semibold text-slate-900">{listing.title}</h2>
        <p className="mt-0.5 text-sm text-slate-600">
          {listing.material_name} · {listing.facility_name}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <MaterialChip category={listing.material_category} />
          {listing.is_hazardous && <HazardBadge />}
          {listing.no_lab_report && <NoLabReportBadge />}
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900">
              {listing.price_per_tonne === null ? NOT_PROVIDED : `₹${Number(listing.price_per_tonne).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}
            </p>
            <p className="text-xs text-slate-500">Price / tonne</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">{tonnesPerMonth(listing.quantity_tonnes_per_month)}</p>
            <p className="text-xs text-slate-500">Quantity</p>
          </div>
        </div>

        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="shrink-0 text-slate-500">Composition</dt>
            <dd className="truncate text-slate-800">{components || listing.composition_notes || NOT_PROVIDED}</dd>
          </div>
          {listing.available_months !== null && (
            <div className="flex gap-2">
              <dt className="shrink-0 text-slate-500">Available</dt>
              <dd className="text-slate-800">{monthList(listing.available_months)}</dd>
            </div>
          )}
        </dl>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {listing.has_document && (
            <a href={`${API_URL}/listings/${listing.id}/document`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
              <FileText aria-hidden className="h-3.5 w-3.5" /> Document
            </a>
          )}
          {listing.has_photo && (
            <a href={`${API_URL}/listings/${listing.id}/photo`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
              <ImageIcon aria-hidden className="h-3.5 w-3.5" /> Photo
            </a>
          )}
          <Link href={`/supplier/listings/${listing.id}#reuse-ideas`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
            <Lightbulb aria-hidden className="h-3.5 w-3.5" /> Reuse ideas
          </Link>
          {listing.source && <SourceLink source={listing.source} />}
        </div>
        {listing.extraction_id !== null && <p className="mt-1 text-xs text-slate-500">Values checked from an uploaded document</p>}

        <div className="mt-auto flex items-center gap-2 pt-4">
          {next && (
            <button onClick={() => move(next.status, next.done)} disabled={busy} className={btn.outline}>
              {busy ? "Saving…" : next.label}
            </button>
          )}
          <Link href={`/supplier/listings/${listing.id}`} className={btn.secondary}>
            Edit
          </Link>
        </div>
        {error && (
          <p className="mt-2 text-sm text-hazard-700" role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

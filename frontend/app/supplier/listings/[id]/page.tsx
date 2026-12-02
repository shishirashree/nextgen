"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { HazardBadge, NoLabReportBadge, StatusBadge } from "@/components/badges";
import { ListingForm } from "@/components/listing-form";
import { ReuseIdeas } from "@/components/reuse-ideas";
import { SourceLink } from "@/components/source-link";
import { ErrorMessage, Loading } from "@/components/states";
import { api, API_URL } from "@/lib/api";
import type { Facility, SupplierListing } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const BACK = "/supplier?tab=listings";

function EditListing() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const listing = useApi<SupplierListing>(`/listings/${id}`);
  const facilities = useApi<Facility[]>("/facilities");
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const documentError = params.get("documentError");

  if (listing.loading || facilities.loading) return <Loading label="Loading listing…" />;
  const loadError = listing.error ?? facilities.error;
  if (loadError || !listing.data || !facilities.data) {
    return (
      <div className="mx-auto max-w-4xl">
        <Link href={BACK} className="text-sm font-medium text-brand-700 hover:underline">
          ← Back to My Listings
        </Link>
        <div className="mt-4">
          <ErrorMessage message={loadError ?? "Could not load this listing."} onRetry={() => { listing.reload(); facilities.reload(); }} />
        </div>
      </div>
    );
  }
  const l = listing.data;

  const remove = async () => {
    if (!window.confirm(`Delete “${l.title}”? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api(`/listings/${l.id}`, { method: "DELETE" });
      router.push(BACK);
    } catch (e) {
      setDeleteError((e as Error).message);
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={BACK} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to My Listings
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Edit listing</h1>
        <StatusBadge status={l.status} />
        {l.is_hazardous && <HazardBadge />}
        {l.no_lab_report && <NoLabReportBadge />}
      </div>
      <div className="mt-1 flex flex-wrap gap-4 text-sm">
        {l.has_document ? (
          <a href={`${API_URL}/listings/${l.id}/document`} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
            View document
          </a>
        ) : (
          <span className="text-slate-500">Document: Not provided</span>
        )}
        {l.source && <SourceLink source={l.source} />}
      </div>

      {documentError && (
        <div className="mt-4">
          <ErrorMessage message={`The listing was saved, but the document could not be attached: ${documentError} Choose the file again below.`} />
        </div>
      )}
      {notice && (
        <p className="mt-4 rounded-card border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="status">
          {notice}
        </p>
      )}

      <div className="mt-6">
        <ListingForm
          key={`${l.id}-${l.status}-${l.has_document}`}
          facilities={facilities.data}
          listing={l}
          onSaved={(saved, err) => {
            setNotice(err ? null : "Changes saved.");
            router.replace(err ? `/supplier/listings/${saved.id}?documentError=${encodeURIComponent(err)}` : `/supplier/listings/${saved.id}`);
            listing.reload();
          }}
        />
      </div>

      <div className="mt-10 border-t border-slate-200 pt-6">
        <ReuseIdeas listingId={l.id} />
      </div>

      <div className="mt-10 border-t border-slate-200 pt-6">
        <button onClick={remove} disabled={deleting} className="text-sm font-medium text-hazard-700 underline disabled:opacity-60">
          {deleting ? "Deleting…" : "Delete listing"}
        </button>
        <p className="mt-1 text-xs text-slate-500">Listings that buyers have enquired about can only be closed, not deleted.</p>
        {deleteError && (
          <p className="mt-2 text-sm text-hazard-700" role="alert">
            {deleteError}
          </p>
        )}
      </div>
    </div>
  );
}

export default function EditListingPage() {
  return (
    <Suspense>
      <EditListing />
    </Suspense>
  );
}

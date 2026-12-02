"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DocumentExtract } from "@/components/document-extract";
import { ListingForm } from "@/components/listing-form";
import { ListingFromDocument } from "@/components/listing-from-document";
import { ErrorMessage, Loading } from "@/components/states";
import { FormSteps } from "@/components/ui";
import type { Facility } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const BACK = "/supplier?tab=listings";

function Choice() {
  const card = "block rounded-card border border-slate-200 bg-white p-6 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-600 hover:shadow-lift";
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={BACK} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to My Listings
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Add a by-product</h1>
      <p className="mt-1 text-sm text-slate-600">Choose how to enter the details. You can edit everything before and after publishing.</p>
      <div className="mt-6">
        <FormSteps current={0} />
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/supplier/listings/new?mode=upload" className={card}>
          <p className="font-semibold text-slate-900">Upload SDS or test report</p>
          <p className="mt-1 text-sm text-slate-600">We read the document and fill in the fields. You check each one against the source text, then publish.</p>
          <p className="mt-3 text-sm font-medium text-brand-700">Recommended</p>
        </Link>
        <Link href="/supplier/listings/new?mode=manual" className={card}>
          <p className="font-semibold text-slate-900">Fill in the form</p>
          <p className="mt-1 text-sm text-slate-600">Type the material, quantity, composition and properties yourself.</p>
        </Link>
      </div>
    </div>
  );
}

function NewListing() {
  const mode = useSearchParams().get("mode");
  const router = useRouter();
  const facilities = useApi<Facility[]>("/facilities");

  if (mode !== "upload" && mode !== "manual") return <Choice />;
  if (facilities.loading) return <Loading label="Loading your facilities…" />;
  if (facilities.error || !facilities.data) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorMessage message={facilities.error ?? "Could not load your facilities."} onRetry={facilities.reload} />
      </div>
    );
  }
  if (facilities.data.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorMessage message="Your company has no facility yet, so a listing has nowhere to come from." />
      </div>
    );
  }
  const list = facilities.data;

  if (mode === "upload") {
    return (
      <DocumentExtract
        backHref="/supplier/listings/new"
        backLabel="← Choose another way"
        title="Add a by-product from a document"
        hint="Upload a Safety Data Sheet (SDS), test report or spec sheet. We suggest the fields, and you check them before anything is published."
        review={(extraction) => <ListingFromDocument extraction={extraction} facilities={list} />}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/supplier/listings/new" className="text-sm font-medium text-brand-700 hover:underline">
        ← Choose another way
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Add a by-product</h1>
      <p className="mt-1 text-sm text-slate-600">Leave anything you don’t know blank. Buyers see “Not provided”.</p>
      <div className="mt-6">
        <FormSteps current={1} />
      </div>
      <div className="mt-6">
        <ListingForm
          facilities={list}
          onSaved={(l, documentError) =>
            router.push(documentError ? `/supplier/listings/${l.id}?documentError=${encodeURIComponent(documentError)}` : `${BACK}&saved=${l.id}`)
          }
        />
      </div>
    </div>
  );
}

export default function NewListingPage() {
  return (
    <Suspense>
      <NewListing />
    </Suspense>
  );
}

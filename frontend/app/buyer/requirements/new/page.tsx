"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DocumentExtract } from "@/components/document-extract";
import { RequirementForm } from "@/components/requirement-form";
import { RequirementFromDocument } from "@/components/requirement-from-document";
import { ErrorMessage, Loading } from "@/components/states";
import { FormSteps } from "@/components/ui";
import type { Facility } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const BACK = "/buyer?tab=requirements";

function Choice() {
  const card = "block rounded-card border border-slate-200 bg-white p-6 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-600 hover:shadow-lift";
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={BACK} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to My Requirements
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Post a need</h1>
      <p className="mt-1 text-sm text-slate-600">Tell suppliers what material you need. You can change it at any time.</p>
      <div className="mt-6">
        <FormSteps current={0} />
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/buyer/requirements/new?mode=manual" className={card}>
          <p className="font-semibold text-slate-900">Fill in a simple form</p>
          <p className="mt-1 text-sm text-slate-600">Material or category, tonnes per month, price, distance and required ranges.</p>
        </Link>
        <Link href="/buyer/requirements/new?mode=upload" className={card}>
          <p className="font-semibold text-slate-900">Upload a requirement spec</p>
          <p className="mt-1 text-sm text-slate-600">We read your spec sheet and fill in the fields. You check each one against the source text.</p>
        </Link>
      </div>
    </div>
  );
}

function NewRequirement() {
  const mode = useSearchParams().get("mode");
  const router = useRouter();
  const facilities = useApi<Facility[]>("/facilities");

  if (mode !== "upload" && mode !== "manual") return <Choice />;
  if (facilities.loading) return <Loading label="Loading your facilities…" />;
  if (facilities.error || !facilities.data || facilities.data.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorMessage
          message={facilities.error ?? "Your company has no facility yet, so there is nowhere to deliver to."}
          onRetry={facilities.error ? facilities.reload : undefined}
        />
      </div>
    );
  }
  const list = facilities.data;

  if (mode === "upload") {
    return (
      <DocumentExtract
        backHref="/buyer/requirements/new"
        backLabel="← Choose another way"
        title="Post a need from a spec sheet"
        hint="Upload the specification for the material you need. We suggest the fields, and you check them before anything is saved."
        review={(extraction) => <RequirementFromDocument extraction={extraction} facilities={list} />}
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/buyer/requirements/new" className="text-sm font-medium text-brand-700 hover:underline">
        ← Choose another way
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Post a need</h1>
      <div className="mt-6">
        <FormSteps current={1} />
      </div>
      <div className="mt-6">
        <RequirementForm facilities={list} onSaved={(r) => router.push(`/buyer/requirements/${r.id}/matches`)} />
      </div>
    </div>
  );
}

export default function NewRequirementPage() {
  return (
    <Suspense>
      <NewRequirement />
    </Suspense>
  );
}

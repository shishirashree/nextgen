"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { RequirementFacts, RequirementStatusBadge, requirementTitle } from "@/components/requirement-card";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import type { BuyerRequirement } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function RequirementMatchesPage() {
  const { id } = useParams<{ id: string }>();
  const { data: r, error, loading, reload } = useApi<BuyerRequirement>(`/requirements/${id}`);

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <Link href="/buyer?tab=matches" className="text-sm text-emerald-700 underline">
        ← Back to dashboard
      </Link>
      {loading && <Loading label="Loading requirement…" />}
      {error && (
        <div className="mt-4">
          <ErrorMessage message={error} onRetry={reload} />
        </div>
      )}
      {r && (
        <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold text-gray-900">Matches for {requirementTitle(r)}</h1>
                <RequirementStatusBadge status={r.status} />
              </div>
              <p className="mt-1 text-sm text-gray-600">
                {r.category} · delivered to {r.facility_name}
              </p>
            </div>
            <Link href={`/buyer/requirements/${r.id}/edit`} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Edit requirement
            </Link>
          </div>
          <div className="mt-4 rounded-lg border border-gray-200 p-4">
            <RequirementFacts r={r} />
          </div>
          <p className="mt-6 text-sm text-gray-600">Potential match — companies must verify technical suitability.</p>
          <div className="mt-3">
            <Empty title="No matches to show yet">
              Matching suppliers within {Number(r.max_distance_km)} km will be listed here, with the reasons for each match, once the
              matching engine is switched on.
            </Empty>
          </div>
        </>
      )}
    </main>
  );
}

"use client";

import Link from "next/link";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import type { ReuseIdeasResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";

/** Reference-backed reuse ideas for one listing, with nearby companies in each receiving industry. Ideas only. */
export function ReuseIdeas({ listingId }: { listingId: number }) {
  const { data, error, loading, reload } = useApi<ReuseIdeasResult>(`/listings/${listingId}/reuse-ideas`);

  return (
    <section id="reuse-ideas" className="scroll-mt-4">
      <h2 className="text-lg font-semibold text-slate-900">Reuse ideas</h2>
      <p className="mt-1 text-sm text-slate-600">
        Documented uses of this material category from reference sources, and companies in that industry near your facility. These are ideas to
        explore, not recipes: each one needs a technical trial with the receiving company.
      </p>
      <div className="mt-3">
        {loading && <Loading label="Looking up reuse ideas…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && data.ideas.length === 0 && (
          <Empty title="No reuse ideas for this category yet">
            Ideas come only from reference sources the SymbioMatch team has added for “{data.material_category}”.
          </Empty>
        )}
        {data && data.ideas.length > 0 && (
          <ul className="space-y-3">
            {data.ideas.map((idea) => (
              <li key={idea.pathway_id} className="rounded-card border border-slate-200 p-4 text-sm bg-white">
                <p className="inline-block rounded bg-accent-50 px-2 py-0.5 text-xs font-medium text-accent-800">{data.label}</p>
                <p className="mt-2 font-medium text-slate-900">
                  {idea.use_case} <span className="font-normal text-slate-500">· {idea.receiving_industry}</span>
                </p>
                {idea.explanation ? (
                  <p className="mt-1 whitespace-pre-line text-slate-700">
                    {idea.explanation}
                    <span className="block text-xs text-slate-500">AI summary of the reference row. Check the source.</span>
                  </p>
                ) : (
                  idea.notes && <p className="mt-1 text-slate-700">{idea.notes}</p>
                )}
                <a href={idea.reference_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-brand-700 underline">
                  Reference source
                </a>
                <div className="mt-3">
                  <p className="font-medium text-slate-800">
                    {idea.receiving_industry} companies within {data.radius_km} km
                  </p>
                  {idea.companies.length === 0 ? (
                    <p className="text-slate-500">None found on SymbioMatch or in public records yet.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-slate-100">
                      {idea.companies.map((c) => (
                        <li key={c.company_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <span>
                            {c.name}
                            {c.city ? `, ${c.city}` : ""} <span className="text-slate-500">· {Number(c.straight_line_km)} km in a straight line</span>
                            {!c.claimed && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Public data — Unclaimed</span>}
                          </span>
                          <Link href={`/profile/${c.company_id}`} className="text-brand-700 underline">
                            View profile
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {data?.explanation_unavailable && data.ideas.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">AI summaries unavailable: {data.explanation_unavailable}</p>
        )}
      </div>
    </section>
  );
}

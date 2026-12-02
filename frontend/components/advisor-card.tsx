"use client";

import type { Advice, Match } from "@/lib/types";

/** AI suggestion over the top matches. The backend has already dropped any part that used a number or listing not on
 *  the cards. Option numbers follow the "Best match" order. */
export function AdvisorCard({ advice, matches, onPick }: { advice: Advice; matches: Match[]; onPick: (listingId: number) => void }) {
  const best = matches.find((m) => m.listing_id === advice.best_pick_listing_id) ?? null;
  const bestOption = advice.per_option.find((o) => o.listing_id === advice.best_pick_listing_id);

  return (
    <section className="rounded-card border border-brand-200 bg-white p-4" aria-labelledby="ai-advisor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-advisor" className="text-lg font-semibold text-slate-900">
          AI Advisor
        </h2>
        <p className="text-xs text-slate-500">AI suggestion based on estimates — verify before deciding.</p>
      </div>

      {best && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-card border border-brand-600 bg-brand-50 p-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-brand-800">Suggested pick</p>
            <p className="font-semibold text-slate-900">
              {bestOption ? `Option ${bestOption.option} · ` : ""}
              {best.company_name}
            </p>
            <p className="text-sm text-slate-600">
              {best.material_name} · match score {best.score} / 100
            </p>
          </div>
          <button onClick={() => onPick(best.listing_id)} className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            Show this match
          </button>
        </div>
      )}

      {advice.summary && <p className="mt-3 text-sm text-slate-800">{advice.summary}</p>}

      {advice.per_option.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-brand-700 underline">Pros and cons per option</summary>
          <ul className="mt-2 space-y-3">
            {advice.per_option.map((o) => (
              <li key={o.listing_id} className="rounded-card border border-slate-200 p-3 bg-white">
                <p className="font-medium text-slate-900">
                  Option {o.option} · {o.company_name}
                  {o.listing_id === advice.best_pick_listing_id && <span className="ml-2 rounded bg-brand-100 px-2 py-0.5 text-xs text-brand-800">Suggested pick</span>}
                </p>
                {o.pros.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {o.pros.map((p) => (
                      <li key={p} className="flex gap-2 text-slate-700">
                        <span aria-hidden className="w-3 font-semibold text-brand-700">+</span>
                        {p}
                      </li>
                    ))}
                  </ul>
                )}
                {o.cons.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {o.cons.map((c) => (
                      <li key={c} className="flex gap-2 text-slate-700">
                        <span aria-hidden className="w-3 font-semibold text-accent-700">−</span>
                        {c}
                      </li>
                    ))}
                  </ul>
                )}
                {o.next_step && <p className="mt-1 text-slate-600">Next step: {o.next_step}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {advice.questions_to_ask_supplier.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-medium text-slate-900">Questions to ask</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {advice.questions_to_ask_supplier.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 text-xs text-slate-500">
        Option numbers follow the Best match order. The advisor only sees the numbers on the cards and never judges technical suitability.
        {advice.dropped > 0 && ` ${advice.dropped} part${advice.dropped === 1 ? " was" : "s were"} removed because ${advice.dropped === 1 ? "it" : "they"} used figures not on the cards.`}
      </p>
    </section>
  );
}

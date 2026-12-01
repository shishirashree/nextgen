"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdvisorCard } from "@/components/advisor-card";
import { CombinedCard } from "@/components/combined-card";
import { CompareTable } from "@/components/compare-table";
import { MatchCard } from "@/components/match-card";
import { RequirementFacts, RequirementStatusBadge, requirementTitle } from "@/components/requirement-card";
import { FigureInput, SavingsCard } from "@/components/savings";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { rupees, tonnesPerMonth } from "@/lib/format";
import type { AdviceResult, BuyerRequirement, CombinedResult, Match, MatchesResult, MatchSort } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const PinMap = dynamic(() => import("@/components/pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-80 rounded-lg border border-gray-200 bg-gray-50" />,
});

const MAX_COMPARE = 3;
const SORTS: { value: MatchSort; label: string }[] = [
  { value: "score", label: "Best match" },
  { value: "delivered_cost", label: "Lowest delivered cost" },
];

export default function RequirementMatchesPage() {
  const { id } = useParams<{ id: string }>();
  const requirement = useApi<BuyerRequirement>(`/requirements/${id}`);
  const [sort, setSort] = useState<MatchSort>("score");
  const [currentPrice, setCurrentPrice] = useState<string | null>(null);
  const result = useApi<MatchesResult>(`/requirements/${id}/matches?sort=${sort}${currentPrice === null ? "" : `&current_price=${currentPrice}`}`);

  const advice = useApi<AdviceResult>(`/requirements/${id}/advice`);
  const combined = useApi<CombinedResult>(`/requirements/${id}/combined`);
  const [requested, setRequested] = useState<Map<number, number>>(new Map()); // listing → enquiry
  const [chosen, setChosen] = useState<number[] | null>(null); // null = the top 3 by default
  const [activeId, setActiveId] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);
  const cards = useRef<Map<number, HTMLElement>>(new Map());
  const compareBox = useRef<HTMLDivElement>(null);

  const matches: Match[] = useMemo(
    () => (result.data?.matches ?? []).map((m) => {
        const enquiryId = requested.get(m.listing_id);
        return enquiryId === undefined ? m : { ...m, quote_requested: true, enquiry_id: enquiryId };
      }),
    [result.data, requested],
  );
  const homes = useMemo(() => (result.data ? [{ location: result.data.buyer_location, label: "Your facility" }] : []), [result.data]);
  const pins = useMemo(
    () => (result.data?.matches ?? []).map((m) => ({ id: m.listing_id, location: m.location, label: m.company_name })),
    [result.data],
  );
  const selected = chosen ?? matches.slice(0, MAX_COMPARE).map((m) => m.listing_id);
  const compared = matches.filter((m) => selected.includes(m.listing_id));

  useEffect(() => {
    if (comparing) compareBox.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [comparing]);

  const toggle = (listingId: number) => {
    setChosen(selected.includes(listingId) ? selected.filter((x) => x !== listingId) : [...selected, listingId]);
  };
  const pick = (listingId: number) => {
    setActiveId(listingId);
    cards.current.get(listingId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const onRequested = (listingId: number, enquiryId: number) => setRequested((s) => new Map(s).set(listingId, enquiryId));

  const r = requirement.data;
  const error = requirement.error ?? (r ? result.error : null);

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <Link href="/buyer?tab=matches" className="text-sm text-emerald-700 underline">
        ← Back to dashboard
      </Link>
      {requirement.loading && !r && <Loading label="Loading requirement…" />}
      {error && (
        <div className="mt-4">
          <ErrorMessage
            message={error}
            onRetry={() => {
              requirement.reload();
              result.reload();
            }}
          />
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

          <div className="mt-4 space-y-1 text-sm text-gray-600">
            <p>Potential match — companies must verify technical suitability.</p>
            {result.data && (
              <p className="text-xs text-gray-500">
                Assumption: freight {rupees(result.data.freight_rate_per_tonne_km)} per tonne per km. Delivered cost = material price + freight.
                Road distance and travel time from OpenStreetMap routing.
              </p>
            )}
          </div>

          {result.loading && !result.data && <Loading label="Finding matches and road distances…" />}

          {matches.length > 0 && combined.data && <CombinedCard result={combined.data} onRequested={onRequested} />}

          {/* The advisor is optional: while it loads a quiet line shows; if it is unavailable the box is hidden. */}
          {matches.length > 0 && advice.loading && !advice.data && (
            <p className="mt-4 text-sm text-gray-500" role="status">
              AI Advisor is reviewing the top matches…
            </p>
          )}
          {matches.length > 0 && advice.data?.advice && (
            <div className="mt-4">
              <AdvisorCard advice={advice.data.advice} matches={matches} onPick={pick} />
            </div>
          )}

          {result.data && matches.length > 0 && (
            <div className="mt-4 grid gap-4 rounded-lg border border-gray-200 p-4 md:grid-cols-2">
              <FigureInput
                id="current-price"
                label="What you pay per tonne today"
                hint="Used only on this page to work out savings. It is not saved or shared."
                applied={currentPrice}
                onApply={setCurrentPrice}
              />
              {result.data.current_price_per_tonne !== null && <RawMaterialSavings data={result.data} need={r.quantity_tonnes_per_month} />}
            </div>
          )}

          {result.data && matches.length === 0 && (
            <div className="mt-4">
              <Empty title="No matches yet">
                No active listings of this material or category are within {Number(r.max_distance_km)} km of your facility
                {result.data.excluded_count > 0 ? ", apart from the ones excluded below" : ""}. You can widen the distance or relax the required
                ranges by editing the requirement.
              </Empty>
            </div>
          )}

          {matches.length > 0 && (
            <>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-md border border-gray-300 p-0.5" role="group" aria-label="Sort matches">
                  {SORTS.map((s) => (
                    <button
                      key={s.value}
                      onClick={() => setSort(s.value)}
                      aria-pressed={sort === s.value}
                      className={`rounded px-3 py-1 text-sm ${sort === s.value ? "bg-emerald-600 text-white" : "text-gray-700 hover:bg-gray-50"}`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setComparing(true)}
                  disabled={compared.length < 2}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Compare selected ({compared.length})
                </button>
              </div>

              {comparing && compared.length > 0 && (
                <div ref={compareBox} className="mt-4 scroll-mt-4">
                  <CompareTable matches={compared} requirementId={r.id} onRequested={onRequested} onClose={() => setComparing(false)} />
                </div>
              )}

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <div className="space-y-3">
                  {matches.map((m, i) => (
                    <MatchCard
                      key={m.listing_id}
                      ref={(el) => {
                        if (el) cards.current.set(m.listing_id, el);
                        else cards.current.delete(m.listing_id);
                      }}
                      match={m}
                      rank={i + 1}
                      active={activeId === m.listing_id}
                      selected={selected.includes(m.listing_id)}
                      selectDisabled={!selected.includes(m.listing_id) && selected.length >= MAX_COMPARE}
                      requirementId={r.id}
                      onSelect={() => toggle(m.listing_id)}
                      onFocus={() => setActiveId(m.listing_id)}
                      onRequested={onRequested}
                      bestPick={advice.data?.advice?.best_pick_listing_id === m.listing_id}
                    />
                  ))}
                </div>
                <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
                  <PinMap homes={homes} pins={pins} activeId={activeId} onPick={pick} label="Map of your facility and matching suppliers" />
                </div>
              </div>
            </>
          )}

          {result.data && result.data.excluded_count > 0 && (
            <details className="mt-6 rounded-lg border border-gray-200 p-4 text-sm">
              <summary className="cursor-pointer font-medium text-gray-900">
                {result.data.excluded_count} {result.data.excluded_count === 1 ? "listing" : "listings"} excluded because a required range is not met
              </summary>
              <ul className="mt-2 space-y-1 text-gray-700">
                {result.data.excluded.map((x) => (
                  <li key={x.listing_id}>
                    {x.company_name} ({x.material_name}): {x.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}

function RawMaterialSavings({ data, need }: { data: MatchesResult; need: string }) {
  const priced = data.matches.filter((m) => m.cost.saving !== null);
  const best = priced.reduce<Match | null>((a, m) => (a === null || Number(m.cost.saving!.per_month) > Number(a.cost.saving!.per_month) ? m : a), null);
  const today = rupees(data.current_price_per_tonne!);
  if (best === null) {
    return (
      <SavingsCard title="Raw material saved per month" amount={null}>
        None of these suppliers has given a price yet, so a saving can&apos;t be worked out. Ask for a quote to get one.
      </SavingsCard>
    );
  }
  const saving = best.cost.saving!;
  if (Number(saving.per_month) <= 0) {
    return (
      <SavingsCard title="Raw material saved per month" amount={null}>
        No priced match is cheaper than your {today} / tonne once freight is added.
      </SavingsCard>
    );
  }
  return (
    <SavingsCard title="Raw material saved per month" amount={`Up to ${rupees(saving.per_month)}`}>
      With {best.company_name}: {today} today − {rupees(best.cost.delivered_per_tonne!)} delivered = {rupees(saving.per_tonne)} / tonne × {tonnesPerMonth(need)}.
      <span className="block text-xs text-emerald-800">Estimate. Freight is an assumption; the supplier&apos;s quote decides the real price.</span>
    </SavingsCard>
  );
}

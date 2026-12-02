"use client";

import { LayoutGrid, MapPinned } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdvisorCard } from "@/components/advisor-card";
import { CombinedOption } from "@/components/combined-card";
import { CompareTable } from "@/components/compare-table";
import { MatchCard, MatchDetail } from "@/components/match-card";
import { RequirementFacts, RequirementStatusBadge, requirementTitle } from "@/components/requirement-card";
import { FigureInput, SavingsCard } from "@/components/savings";
import { Empty, ErrorMessage } from "@/components/states";
import { Card, Drawer, PageHeader, Pill, SkeletonCards, btn } from "@/components/ui";
import { rupees, tonnesPerMonth } from "@/lib/format";
import type { AdviceResult, BuyerRequirement, Match, MatchesResult, MatchSort } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const PinMap = dynamic(() => import("@/components/pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-80 rounded-card border border-slate-200 bg-slate-50" />,
});

const MAX_COMPARE = 3;
const SORTS: { value: MatchSort; label: string }[] = [
  { value: "score", label: "Best match" },
  { value: "delivered_cost", label: "Lowest delivered cost" },
];

type Filter = "all" | "joined" | "priced" | "no_warnings";
const FILTERS: { value: Filter; label: string; keep: (m: Match) => boolean }[] = [
  { value: "all", label: "All", keep: () => true },
  { value: "joined", label: "On SymbioMatch", keep: (m) => m.company_claimed },
  { value: "priced", label: "Price given", keep: (m) => m.cost.price_per_tonne !== null },
  { value: "no_warnings", label: "No warnings", keep: (m) => !m.reasons.some((x) => x.kind === "warning") },
];

export default function RequirementMatchesPage() {
  const { id } = useParams<{ id: string }>();
  const requirement = useApi<BuyerRequirement>(`/requirements/${id}`);
  const [sort, setSort] = useState<MatchSort>("score");
  const [currentPrice, setCurrentPrice] = useState<string | null>(null);
  const result = useApi<MatchesResult>(`/requirements/${id}/matches?sort=${sort}${currentPrice === null ? "" : `&current_price=${currentPrice}`}`);

  const advice = useApi<AdviceResult>(`/requirements/${id}/advice`);
  const [requested, setRequested] = useState<Map<number, number>>(new Map()); // listing → enquiry
  const [chosen, setChosen] = useState<number[] | null>(null); // null = the top 3 by default
  const [activeId, setActiveId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"grid" | "map">("grid");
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
    setOpenId(listingId);
  };
  const closeDrawer = useCallback(() => {
    setOpenId(null);
    if (activeId !== null) cards.current.get(activeId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId]);
  const shown = matches.filter(FILTERS.find((f) => f.value === filter)!.keep);
  const opened = matches.find((m) => m.listing_id === openId) ?? null;
  const onRequested = (listingId: number, enquiryId: number) => setRequested((s) => new Map(s).set(listingId, enquiryId));

  const r = requirement.data;
  const error = requirement.error ?? (r ? result.error : null);

  return (
    <>
      {requirement.loading && !r && <SkeletonCards label="Loading requirement…" />}
      {error && (
        <ErrorMessage
          message={error}
          onRetry={() => {
            requirement.reload();
            result.reload();
          }}
        />
      )}
      {r && (
        <>
          <PageHeader
            back={{ href: "/buyer?tab=matches", label: "Back to matches" }}
            title={`Matches for ${requirementTitle(r)}`}
            subtitle={
              <span className="flex flex-wrap items-center gap-2">
                <RequirementStatusBadge status={r.status} /> {r.category} · delivered to {r.facility_name}
              </span>
            }
            actions={
              <Link href={`/buyer/requirements/${r.id}/edit`} className={btn.secondary}>
                Edit requirement
              </Link>
            }
          />
          <Card>
            <RequirementFacts r={r} />
          </Card>

          <div className="mt-4 space-y-1 text-sm text-slate-600">
            <p>Potential match — companies must verify technical suitability.</p>
            {result.data && (
              <p className="text-xs text-slate-500">
                Assumption: freight {rupees(result.data.freight_rate_per_tonne_km)} per tonne per km. Delivered cost = material price + freight.
                Road distance and travel time from OpenStreetMap routing.
              </p>
            )}
          </div>

          {result.loading && !result.data && (
            <div className="mt-6">
              <SkeletonCards count={6} label="Finding matches and road distances…" />
            </div>
          )}

          {matches.length > 0 && <CombinedOption requirementId={r.id} onRequested={onRequested} />}

          {/* The advisor is optional: while it loads a quiet line shows; if it is unavailable the box is hidden. */}
          {matches.length > 0 && advice.loading && !advice.data && (
            <p className="mt-4 text-sm text-slate-600" role="status">
              AI Advisor is reviewing the top matches…
            </p>
          )}
          {matches.length > 0 && advice.data?.advice && (
            <div className="mt-4">
              <AdvisorCard advice={advice.data.advice} matches={matches} onPick={pick} />
            </div>
          )}

          {result.data && matches.length > 0 && (
            <Card className="mt-4 grid gap-4 md:grid-cols-2">
              <FigureInput
                id="current-price"
                label="What you pay per tonne today"
                hint="Used only on this page to work out savings. It is not saved or shared."
                applied={currentPrice}
                onApply={setCurrentPrice}
              />
              {result.data.current_price_per_tonne !== null && <RawMaterialSavings data={result.data} need={r.quantity_tonnes_per_month} />}
            </Card>
          )}

          {result.data && matches.length === 0 && (
            <div className="mt-6">
              <Empty title="No matches yet" action={{ href: `/buyer/requirements/${r.id}/edit`, label: "Edit requirement" }}>
                No active listings of this material or category are within {Number(r.max_distance_km)} km of your facility
                {result.data.excluded_count > 0 ? ", apart from the ones excluded below" : ""}. You can widen the distance or relax the required
                ranges by editing the requirement.
              </Empty>
            </div>
          )}

          {matches.length > 0 && (
            <>
              <h2 className="sr-only">Matches</h2>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filter matches">
                  {FILTERS.map((f) => (
                    <Pill key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
                      {f.label}
                    </Pill>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm text-slate-600">
                    Sort
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value as MatchSort)}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800"
                    >
                      {SORTS.map((x) => (
                        <option key={x.value} value={x.value}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="inline-flex rounded-full border border-slate-300 bg-white p-0.5" role="group" aria-label="View">
                    {(
                      [
                        ["grid", "Grid", LayoutGrid],
                        ["map", "Map", MapPinned],
                      ] as const
                    ).map(([v, label, Icon]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setView(v)}
                        aria-pressed={view === v}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${view === v ? "bg-brand-700 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                      >
                        <Icon aria-hidden className="h-4 w-4" />
                        {label}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => setComparing(true)} disabled={compared.length < 2} className={btn.primary}>
                    Compare selected ({compared.length})
                  </button>
                </div>
              </div>

              {comparing && compared.length > 0 && (
                <div ref={compareBox} className="mt-4 scroll-mt-20">
                  <CompareTable matches={compared} requirementId={r.id} onRequested={onRequested} onClose={() => setComparing(false)} />
                </div>
              )}

              {shown.length === 0 && (
                <p className="mt-4 rounded-card border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
                  No matches with this filter.{" "}
                  <button type="button" onClick={() => setFilter("all")} className="font-medium text-brand-700 underline">
                    Show all
                  </button>
                </p>
              )}

              {view === "grid" ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {shown.map((m) => (
                    <MatchCard
                      key={m.listing_id}
                      ref={(el) => {
                        if (el) cards.current.set(m.listing_id, el);
                        else cards.current.delete(m.listing_id);
                      }}
                      match={m}
                      rank={matches.indexOf(m) + 1}
                      active={activeId === m.listing_id}
                      selected={selected.includes(m.listing_id)}
                      selectDisabled={!selected.includes(m.listing_id) && selected.length >= MAX_COMPARE}
                      requirementId={r.id}
                      onSelect={() => toggle(m.listing_id)}
                      onOpen={() => pick(m.listing_id)}
                      onRequested={onRequested}
                      bestPick={advice.data?.advice?.best_pick_listing_id === m.listing_id}
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-4 h-[70vh] min-h-96">
                  <PinMap homes={homes} pins={pins} activeId={activeId} onPick={pick} label="Map of your facility and matching suppliers. Choose a pin to see details." />
                </div>
              )}
            </>
          )}

          {result.data && result.data.excluded_count > 0 && (
            <details className="mt-6 rounded-card border border-slate-200 bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium text-slate-900">
                {result.data.excluded_count} {result.data.excluded_count === 1 ? "listing" : "listings"} excluded because a required range is not met
              </summary>
              <ul className="mt-2 space-y-1 text-slate-700">
                {result.data.excluded.map((x) => (
                  <li key={x.listing_id}>
                    {x.company_name} ({x.material_name}): {x.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <Drawer open={opened !== null} title={opened?.company_name ?? ""} onClose={closeDrawer}>
            {opened && <MatchDetail match={opened} requirementId={r.id} onRequested={onRequested} />}
          </Drawer>
        </>
      )}
    </>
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
      <span className="block text-xs text-brand-800">Estimate. Freight is an assumption; the supplier&apos;s quote decides the real price.</span>
    </SavingsCard>
  );
}

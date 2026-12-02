"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ReasonList, topReasons } from "@/components/match-card";
import { FigureInput, SavingsCard } from "@/components/savings";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { km, rupees, rupeesPerTonne, tonnesPerMonth, trustText } from "@/lib/format";
import type { NearbyBuyer, NearbyBuyersResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const PinMap = dynamic(() => import("@/components/pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-80 rounded-lg border border-slate-200 bg-slate-50" />,
});

function BuyerCard({ b, rank, active, onFocus }: { b: NearbyBuyer; rank: number; active: boolean; onFocus: () => void }) {
  return (
    <article onClick={onFocus} className={`rounded-card border p-4 transition-colors ${active ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">{rank}</span>
            <h2 className="font-semibold text-slate-900">
              <Link href={`/profile/${b.company_id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                {b.company_name}
              </Link>
            </h2>
            {b.spcb_authorised && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">SPCB-authorised receiver</span>}
          </div>
          <p className="mt-0.5 text-sm text-slate-600">
            Needs {b.material_wanted ?? b.category} · {b.city ?? "City not provided"}
          </p>
          <p className="text-sm text-slate-600">
            Matches your listing: <span className="font-medium text-slate-900">{b.listing_title}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold text-slate-900">{b.score}</p>
          <p className="text-xs text-slate-500">match score / 100</p>
        </div>
      </div>

      <div className="mt-3">
        <ReasonList reasons={topReasons(b.reasons)} />
        <details className="mt-1 text-sm" onClick={(e) => e.stopPropagation()}>
          <summary className="cursor-pointer text-xs text-brand-700 underline">All reasons and points</summary>
          <div className="mt-2 space-y-2">
            <ReasonList reasons={b.reasons} />
            <p className="text-xs text-slate-500">
              Points: material {b.breakdown.material}/35 · quantity {b.breakdown.quantity}/20 · spec {b.breakdown.spec}/25 · distance{" "}
              {b.breakdown.distance}/10 · trust {b.breakdown.trust}/10
            </p>
          </div>
        </details>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-slate-500">Needs</dt>
          <dd className="font-medium text-slate-900">{tonnesPerMonth(b.quantity_tonnes_per_month)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Max price</dt>
          <dd className="text-slate-900">{rupeesPerTonne(b.max_price_per_tonne)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Distance</dt>
          <dd className="text-slate-900">{km(b.straight_line_km)} (straight line)</dd>
        </div>
        <div>
          <dt className="text-slate-500">Buyer trust score</dt>
          <dd className="text-slate-900">{trustText(b.trust_score)}</dd>
        </div>
        {b.disposal_avoided && (
          <div className="col-span-2">
            <dt className="text-slate-500">Disposal cost avoided / month</dt>
            <dd className="font-medium text-brand-700">
              {rupees(b.disposal_avoided.per_month)} <span className="font-normal text-slate-500">for {tonnesPerMonth(b.disposal_avoided.tonnes_per_month)}</span>
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs text-slate-500">The buyer sends the quote request from their Matches page.</p>
        {b.enquiry_id !== null ? (
          <Link href={`/deals/${b.enquiry_id}`} className="rounded-full bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            Open deal room
          </Link>
        ) : (
          <Link href={`/profile/${b.company_id}`} className="rounded-full border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            View buyer profile
          </Link>
        )}
      </div>
    </article>
  );
}

function DisposalSavings({ data }: { data: NearbyBuyersResult }) {
  const best = data.buyers.reduce<NearbyBuyer | null>(
    (a, b) => (b.disposal_avoided && (a === null || Number(b.disposal_avoided.per_month) > Number(a.disposal_avoided!.per_month)) ? b : a),
    null,
  );
  if (best === null || !best.disposal_avoided) return null;
  return (
    <SavingsCard title="Disposal cost avoided per month" amount={`Up to ${rupees(best.disposal_avoided.per_month)}`}>
      With {best.company_name}: {rupees(data.disposal_cost_per_tonne!)} / tonne × {tonnesPerMonth(best.disposal_avoided.tonnes_per_month)} (the smaller of your
      supply and their need).
      <span className="block text-xs text-brand-800">Estimate from your own figure. It does not include any sale price.</span>
    </SavingsCard>
  );
}

export function NearbyBuyers() {
  const [disposalCost, setDisposalCost] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<NearbyBuyersResult>(
    `/supplier/nearby-buyers${disposalCost === null ? "" : `?disposal_cost=${disposalCost}`}`,
  );
  const [activeId, setActiveId] = useState<number | null>(null);
  const cards = useRef<Map<number, HTMLElement>>(new Map());

  const homes = useMemo(() => (data?.facilities ?? []).map((f) => ({ location: f.location, label: `Your facility: ${f.name}` })), [data]);
  const pins = useMemo(() => (data?.buyers ?? []).map((b) => ({ id: b.requirement_id, location: b.location, label: b.company_name })), [data]);

  if (loading && !data) return <Loading label="Finding open requirements near you…" />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!data) return null;

  if (data.active_listings === 0) {
    return (
      <Empty title="No active listings yet">
        Nearby buyers are matched against your <strong>active</strong> listings. Publish a listing (set it to Active) under My Listings to see open
        requirements within {data.radius_km} km.
      </Empty>
    );
  }

  const pick = (id: number) => {
    setActiveId(id);
    cards.current.get(id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-sm text-slate-600">
        <p>
          Open buyer requirements within {data.radius_km} km of your facilities (and within each buyer&apos;s own maximum distance) that your active
          listings match. You get an alert when a new one is posted.
        </p>
        <p>Potential match — companies must verify technical suitability.</p>
      </div>

      {data.buyers.length === 0 ? (
        <Empty title="No nearby buyers yet">
          No open requirement within {data.radius_km} km matches your active listings right now. The bell will alert you when a buyer posts one.
        </Empty>
      ) : (
        <>
          <div className="grid gap-4 rounded-card border border-slate-200 p-4 md:grid-cols-2 bg-white">
            <FigureInput
              id="disposal-cost"
              label="What you pay per tonne to dispose of it today"
              hint="Used only on this page to work out savings. It is not saved or shared."
              applied={disposalCost}
              onApply={setDisposalCost}
            />
            {data.disposal_cost_per_tonne !== null && <DisposalSavings data={data} />}
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="space-y-3">
              {data.buyers.map((b, i) => (
                <div
                  key={b.requirement_id}
                  ref={(el) => {
                    if (el) cards.current.set(b.requirement_id, el);
                    else cards.current.delete(b.requirement_id);
                  }}
                >
                  <BuyerCard b={b} rank={i + 1} active={activeId === b.requirement_id} onFocus={() => setActiveId(b.requirement_id)} />
                </div>
              ))}
            </div>
            <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
              <PinMap homes={homes} pins={pins} activeId={activeId} onPick={pick} label="Map of your facilities and nearby buyers" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

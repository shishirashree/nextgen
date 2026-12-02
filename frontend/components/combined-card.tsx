"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { HazardBadge, NoLabReportBadge } from "@/components/badges";
import { api } from "@/lib/api";
import { rupees, rupeesPerTonne, tonnesPerMonth } from "@/lib/format";
import type { CombinedPart, CombinedResult, GroupQuoteResult, SharedTruck } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const RouteMap = dynamic(() => import("@/components/route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <div className="h-72 animate-pulse rounded-card border border-line bg-slate-100" />,
});

const DEFAULT_CAPACITY = "20";

function km(v: string): string {
  return `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km`;
}

function SharedTruckCard({ truck, parts, buyer }: { truck: SharedTruck; parts: CombinedPart[]; buyer: CombinedResult["buyer_location"] }) {
  const ordered = useMemo(() => {
    const byId = new Map(parts.map((p) => [p.listing_id, p]));
    return truck.pickup_order.map((id) => byId.get(id)).filter((p): p is CombinedPart => p !== undefined);
  }, [truck, parts]);
  const stops = useMemo(() => ordered.map((p) => ({ location: p.location, label: p.company_name })), [ordered]);
  const saving = Number(truck.saving_percent);
  return (
    <div className="mt-4 rounded-card border border-line p-4 bg-white">
      <h3 className="font-semibold text-slate-900">Shared truck</h3>
      <p className="text-sm text-slate-600">One truck collects from every supplier in this order, then drives to your facility.</p>
      <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-800">
        {ordered.map((p, i) => (
          <li key={p.listing_id}>
            <span className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">{i + 1}</span>
            {p.company_name}
          </li>
        ))}
        <li>→ Your facility</li>
      </ol>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <RouteMap line={truck.route_geometry} stops={stops} buyer={buyer} />
        <div className="text-sm">
          {truck.shared_trips > 1 && (
            <p className="mb-2 rounded bg-accent-50 px-3 py-2 font-medium text-accent-800">
              Needs {truck.shared_trips} trips a month: {tonnesPerMonth(String(parts.reduce((a, p) => a + Number(p.tonnes_allocated), 0)))} on a{" "}
              {Number(truck.truck_capacity_tonnes)} t truck.
            </p>
          )}
          <table className="w-full text-left">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-medium">
                  <span className="sr-only">Measure</span>
                </th>
                <th className="py-1 pr-3 font-medium">Shared truck</th>
                <th className="py-1 font-medium">Separate trucks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <th scope="row" className="py-1.5 pr-3 font-normal text-slate-500">Road distance per round</th>
                <td className="py-1.5 pr-3">{km(truck.shared_km_per_trip)}</td>
                <td className="py-1.5">{km(truck.separate_km_per_trip)}</td>
              </tr>
              <tr>
                <th scope="row" className="py-1.5 pr-3 font-normal text-slate-500">Trips a month</th>
                <td className="py-1.5 pr-3">{truck.shared_trips}</td>
                <td className="py-1.5">{truck.separate_trips}</td>
              </tr>
              <tr>
                <th scope="row" className="py-1.5 pr-3 font-normal text-slate-500">Total km a month</th>
                <td className="py-1.5 pr-3">{km(truck.shared_km_total)}</td>
                <td className="py-1.5">{km(truck.separate_km_total)}</td>
              </tr>
              <tr>
                <th scope="row" className="py-1.5 pr-3 font-normal text-slate-500">Freight / tonne</th>
                <td className="py-1.5 pr-3 font-semibold text-slate-900">{rupees(truck.freight_shared_per_tonne)}</td>
                <td className="py-1.5 font-semibold text-slate-900">{rupees(truck.freight_separate_per_tonne)}</td>
              </tr>
            </tbody>
          </table>
          <p className={`mt-3 text-base font-semibold ${saving > 0 ? "text-brand-800" : "text-slate-700"}`}>
            {saving > 0 ? `Shared truck saves about ${truck.saving_percent}% on freight` : "No freight saving from sharing a truck here"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {truck.label} Each trip is costed as a full {Number(truck.truck_capacity_tonnes)} t load at the assumed freight rate. Pickup order and road
            distance from OpenStreetMap routing.
            {truck.separate_km_estimated && " Some separate-truck distances are estimates (straight line × 1.3)."}
          </p>
        </div>
      </div>
    </div>
  );
}

/** "Combined option": shown above the matches when no single supplier covers the buyer's tonnes/month. */
export function CombinedOption({ requirementId, onRequested }: { requirementId: number; onRequested: (listingId: number, enquiryId: number) => void }) {
  const [capacity, setCapacity] = useState(DEFAULT_CAPACITY);
  const [draft, setDraft] = useState(DEFAULT_CAPACITY);
  const { data } = useApi<CombinedResult>(`/requirements/${requirementId}/combined?truck_capacity=${encodeURIComponent(capacity)}`);
  if (!data) return null;
  const apply = () => {
    if (Number(draft) > 0 && Number(draft) <= 100) setCapacity(draft.trim());
  };
  return (
    <CombinedCard result={data} onRequested={onRequested}>
      <div className="mt-4 flex flex-wrap items-end gap-2 text-sm">
        <label className="block">
          <span className="text-slate-700">Truck capacity (t)</span>
          <input
            type="number"
            min={1}
            max={100}
            step="any"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={apply}
            onKeyDown={(e) => e.key === "Enter" && apply()}
            className="mt-0.5 block w-28 rounded-xl border border-slate-300 px-2 py-1"
          />
        </label>
        <button type="button" onClick={apply} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Update
        </button>
      </div>
      {data.shared_truck && data.combined && <SharedTruckCard truck={data.shared_truck} parts={data.combined.parts} buyer={data.buyer_location} />}
      {data.shared_truck_unavailable && <p className="mt-3 text-sm text-slate-600">{data.shared_truck_unavailable}</p>}
    </CombinedCard>
  );
}

function CombinedCard({
  result,
  onRequested,
  children,
}: {
  result: CombinedResult;
  onRequested: (listingId: number, enquiryId: number) => void;
  children?: React.ReactNode;
}) {
  const [enquiries, setEnquiries] = useState<Map<number, number>>(new Map()); // listing → enquiry
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const combined = result.combined;
  if (!combined) {
    if (result.single_supplier_covers || !result.message) return null;
    return <p className="mt-4 rounded-card border border-line bg-slate-50 p-3 text-sm text-slate-600">Combined option: {result.message}</p>;
  }
  const enquiryOf = (listingId: number, fallback: number | null) => enquiries.get(listingId) ?? fallback;
  const allRequested = combined.parts.every((p) => enquiryOf(p.listing_id, p.enquiry_id) !== null);

  async function requestAll() {
    setBusy(true);
    setError(null);
    try {
      const out = await api<GroupQuoteResult>("/enquiries/group", {
        body: { requirement_id: result.requirement_id, listing_ids: combined!.parts.map((p) => p.listing_id) },
      });
      const next = new Map(enquiries);
      out.enquiries.forEach((e) => {
        next.set(e.listing_id, e.id);
        onRequested(e.listing_id, e.id);
      });
      setEnquiries(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-card border-2 border-brand-700 p-4" aria-labelledby="combined-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="combined-title" className="text-lg font-semibold text-slate-900">
            Combined option: {combined.parts.length} suppliers together
          </h2>
          <p className="text-sm text-slate-600">
            No single supplier covers your {tonnesPerMonth(result.need_tonnes_per_month)}. Together these do. Each supplier delivers separately.
          </p>
        </div>
        {allRequested ? (
          <span className="rounded-full bg-brand-50 px-4 py-2 text-sm font-medium text-brand-800">Quotes requested from all</span>
        ) : (
          <button onClick={requestAll} disabled={busy} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60">
            {busy ? "Requesting…" : "Request quotes from all"}
          </button>
        )}
      </div>
      <p className="mt-2 rounded bg-accent-50 px-3 py-2 text-sm font-medium text-accent-800">{combined.warning}</p>
      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 pr-3 font-medium">Supplier</th>
              <th className="py-1 pr-3 font-medium">Takes</th>
              <th className="py-1 pr-3 font-medium">Road distance</th>
              <th className="py-1 pr-3 font-medium">Delivered cost / tonne</th>
              <th className="py-1 font-medium">Deal room</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {combined.parts.map((p, i) => {
              const enquiryId = enquiryOf(p.listing_id, p.enquiry_id);
              return (
                <tr key={p.listing_id} className="align-top">
                  <td className="py-2 pr-3">
                    <span className="font-medium text-slate-900">
                      {i + 1}. {p.company_name}
                    </span>
                    <span className="block text-slate-500">
                      {p.material_name} · score {p.score}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {p.is_hazardous && <HazardBadge />}
                      {p.no_lab_report && <NoLabReportBadge />}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    {tonnesPerMonth(p.tonnes_allocated)}
                    <span className="block text-xs text-slate-500">of {tonnesPerMonth(p.quantity_tonnes_per_month)} offered</span>
                  </td>
                  <td className="py-2 pr-3">
                    {Number(p.road_km)} km{p.road_km_estimated && <span className="block text-xs text-slate-500">estimated</span>}
                  </td>
                  <td className="py-2 pr-3">{p.price_per_tonne === null ? "Price on request" : rupeesPerTonne(p.delivered_per_tonne)}</td>
                  <td className="py-2">
                    {enquiryId !== null ? (
                      <Link href={`/deals/${enquiryId}`} className="text-brand-700 underline">
                        Open
                      </Link>
                    ) : (
                      <span className="text-slate-500">Not requested</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-slate-900">
        Combined delivered cost:{" "}
        <span className="font-semibold">
          {combined.weighted_delivered_per_tonne === null
            ? "Not available — a supplier has not given a price"
            : `${rupeesPerTonne(combined.weighted_delivered_per_tonne)} (weighted by tonnes)`}
        </span>
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Assumption: freight {rupees(result.freight_rate_per_tonne_km)} per tonne per km. Potential match — companies must verify technical suitability.
      </p>
      {error && (
        <p className="mt-2 text-sm text-hazard-700" role="alert">
          {error}
        </p>
      )}
      {children}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { HazardBadge, NoLabReportBadge } from "@/components/badges";
import { api } from "@/lib/api";
import { rupees, rupeesPerTonne, tonnesPerMonth } from "@/lib/format";
import type { CombinedResult, GroupQuoteResult } from "@/lib/types";

/** "Combined option": shown above the matches when no single supplier covers the buyer's tonnes/month. */
export function CombinedCard({ result, onRequested }: { result: CombinedResult; onRequested: (listingId: number, enquiryId: number) => void }) {
  const [enquiries, setEnquiries] = useState<Map<number, number>>(new Map()); // listing → enquiry
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const combined = result.combined;
  if (!combined) {
    if (result.single_supplier_covers || !result.message) return null;
    return <p className="mt-4 rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600">Combined option: {result.message}</p>;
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
    <section className="mt-4 rounded-lg border-2 border-emerald-600 p-4" aria-labelledby="combined-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="combined-title" className="text-lg font-semibold text-gray-900">
            Combined option: {combined.parts.length} suppliers together
          </h2>
          <p className="text-sm text-gray-600">
            No single supplier covers your {tonnesPerMonth(result.need_tonnes_per_month)}. Together these do. Each supplier delivers separately.
          </p>
        </div>
        {allRequested ? (
          <span className="rounded-md bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">Quotes requested from all</span>
        ) : (
          <button onClick={requestAll} disabled={busy} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
            {busy ? "Requesting…" : "Request quotes from all"}
          </button>
        )}
      </div>
      <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">{combined.warning}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-gray-500">
            <tr>
              <th className="py-1 pr-3 font-medium">Supplier</th>
              <th className="py-1 pr-3 font-medium">Takes</th>
              <th className="py-1 pr-3 font-medium">Road distance</th>
              <th className="py-1 pr-3 font-medium">Delivered cost / tonne</th>
              <th className="py-1 font-medium">Deal room</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {combined.parts.map((p, i) => {
              const enquiryId = enquiryOf(p.listing_id, p.enquiry_id);
              return (
                <tr key={p.listing_id} className="align-top">
                  <td className="py-2 pr-3">
                    <span className="font-medium text-gray-900">
                      {i + 1}. {p.company_name}
                    </span>
                    <span className="block text-gray-500">
                      {p.material_name} · score {p.score}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {p.is_hazardous && <HazardBadge />}
                      {p.no_lab_report && <NoLabReportBadge />}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    {tonnesPerMonth(p.tonnes_allocated)}
                    <span className="block text-xs text-gray-500">of {tonnesPerMonth(p.quantity_tonnes_per_month)} offered</span>
                  </td>
                  <td className="py-2 pr-3">
                    {Number(p.road_km)} km{p.road_km_estimated && <span className="block text-xs text-gray-500">estimated</span>}
                  </td>
                  <td className="py-2 pr-3">{p.price_per_tonne === null ? "Price on request" : rupeesPerTonne(p.delivered_per_tonne)}</td>
                  <td className="py-2">
                    {enquiryId !== null ? (
                      <Link href={`/deals/${enquiryId}`} className="text-emerald-700 underline">
                        Open
                      </Link>
                    ) : (
                      <span className="text-gray-500">Not requested</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-gray-900">
        Combined delivered cost:{" "}
        <span className="font-semibold">
          {combined.weighted_delivered_per_tonne === null
            ? "Not available — a supplier has not given a price"
            : `${rupeesPerTonne(combined.weighted_delivered_per_tonne)} (weighted by tonnes)`}
        </span>
      </p>
      <p className="mt-1 text-xs text-gray-500">
        Assumption: freight {rupees(result.freight_rate_per_tonne_km)} per tonne per km. Potential match — companies must verify technical suitability.
      </p>
      {error && (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

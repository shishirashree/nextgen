"use client";

import { CompanyBadge, HazardBadge, NoLabReportBadge } from "@/components/badges";
import { deliveredText, type OnRequested, QuoteAction, roadText, specFitText } from "@/components/match-card";
import { hours, rupees, tonnesPerMonth, trustText } from "@/lib/format";
import type { Match } from "@/lib/types";

const ROWS: { label: string; value: (m: Match) => React.ReactNode }[] = [
  { label: "Material price / tonne", value: (m) => (m.cost.price_per_tonne === null ? "Price on request" : rupees(m.cost.price_per_tonne)) },
  { label: "Freight / tonne", value: (m) => rupees(m.cost.freight_per_tonne) },
  { label: "Delivered cost / tonne", value: (m) => <span className="font-semibold">{deliveredText(m)}</span> },
  { label: "Monthly cost for your need", value: (m) => (m.cost.monthly_cost === null ? "Price on request" : rupees(m.cost.monthly_cost)) },
  { label: "Road distance", value: roadText },
  { label: "Travel time", value: (m) => hours(m.route.duration_hours) },
  { label: "Quantity available", value: (m) => tonnesPerMonth(m.quantity_tonnes_per_month) },
  { label: "Spec fit", value: specFitText },
  { label: "Trust score", value: (m) => trustText(m.trust_score) },
  { label: "Match score", value: (m) => `${m.score} / 100` },
];

export function CompareTable({
  matches,
  requirementId,
  onRequested,
  onClose,
}: {
  matches: Match[];
  requirementId: number;
  onRequested: OnRequested;
  onClose: () => void;
}) {
  return (
    <section className="rounded-card border border-brand-200 p-4 bg-white" aria-label="Compare matches">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">Compare {matches.length} matches</h2>
        <button onClick={onClose} className="text-sm text-slate-600 underline">
          Close
        </button>
      </div>
      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line align-top">
              <th className="w-48 py-2 pr-3 font-normal text-slate-500" scope="col">
                Supplier
              </th>
              {matches.map((m) => (
                <th key={m.listing_id} scope="col" className="py-2 pr-3">
                  <p className="font-semibold text-slate-900">{m.company_name}</p>
                  <p className="text-xs font-normal text-slate-600">
                    {m.material_name} · {m.city ?? "City not provided"}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <CompanyBadge claimed={m.company_claimed} />
                    {m.is_hazardous && <HazardBadge />}
                    {m.no_lab_report && <NoLabReportBadge />}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-slate-100">
                <th scope="row" className="py-2 pr-3 font-normal text-slate-500">
                  {row.label}
                </th>
                {matches.map((m) => (
                  <td key={m.listing_id} className="py-2 pr-3 text-slate-900">
                    {row.value(m)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td />
              {matches.map((m) => (
                <td key={m.listing_id} className="py-3 pr-3 align-top">
                  <QuoteAction match={m} requirementId={requirementId} onRequested={onRequested} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

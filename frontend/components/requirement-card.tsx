import Link from "next/link";
import { km, propertyLabel, rangeText, rupeesPerTonne, tonnesPerMonth } from "@/lib/format";
import type { BuyerRequirement } from "@/lib/types";

export function requirementTitle(r: BuyerRequirement): string {
  return r.material_name ?? r.category;
}

export function RequirementStatusBadge({ status }: { status: BuyerRequirement["status"] }) {
  const style = status === "open" ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-600";
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${style}`}>{status === "open" ? "Open" : "Closed"}</span>;
}

/** Quantity, price, distance and required ranges in plain English. */
export function RequirementFacts({ r }: { r: BuyerRequirement }) {
  const ranges = Object.entries(r.spec);
  return (
    <>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-gray-500">Quantity needed</dt>
          <dd className="text-gray-900">{tonnesPerMonth(r.quantity_tonnes_per_month)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Maximum price</dt>
          <dd className="text-gray-900">{r.max_price_per_tonne === null ? "Open on price" : rupeesPerTonne(r.max_price_per_tonne)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Maximum distance</dt>
          <dd className="text-gray-900">{km(r.max_distance_km)}</dd>
        </div>
      </dl>
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {ranges.length === 0 && <span className="text-gray-500">No required ranges</span>}
        {ranges.map(([k, v]) => (
          <span key={k} className="rounded bg-gray-100 px-2 py-0.5 text-gray-700">
            {propertyLabel(k)} {rangeText(v)}
          </span>
        ))}
      </div>
    </>
  );
}

export function RequirementCard({ r }: { r: BuyerRequirement }) {
  return (
    <article className="rounded-lg border border-gray-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-gray-900">{requirementTitle(r)}</h3>
            <RequirementStatusBadge status={r.status} />
          </div>
          <p className="text-sm text-gray-600">
            {r.category} · {r.facility_name}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/buyer/requirements/${r.id}/matches`} className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
            View matches
          </Link>
          <Link href={`/buyer/requirements/${r.id}/edit`} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Edit
          </Link>
        </div>
      </div>
      <div className="mt-3">
        <RequirementFacts r={r} />
      </div>
    </article>
  );
}

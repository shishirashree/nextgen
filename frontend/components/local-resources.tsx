"use client";

import { useState } from "react";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { rupees, rupeesPerTonne, tonnesPerMonth } from "@/lib/format";
import type { Facility, LocalResourcesResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function Resources({ facilityId }: { facilityId: number }) {
  const { data, error, loading, reload } = useApi<LocalResourcesResult>(`/facilities/${facilityId}/local-resources`);
  if (loading) return <Loading label="Finding by-products near this facility…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load local resources."} onRetry={reload} />;
  if (data.groups.length === 0) {
    return <Empty title={`No by-products within ${data.radius_km} km yet`}>When suppliers near {data.facility_name} list materials, they will be summed up here.</Empty>;
  }
  return (
    <div className="space-y-2">
      <div className="relative overflow-x-auto rounded-card border border-line bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Listings</th>
              <th className="px-3 py-2 font-medium">Total quantity</th>
              <th className="px-3 py-2 font-medium">Average delivered cost / tonne</th>
              <th className="px-3 py-2 font-medium">Nearest by road</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.groups.map((g) => (
              <tr key={g.category} className="align-top">
                <td className="px-3 py-2">
                  <span className="font-medium text-slate-900">{g.category}</span>
                  <span className="block text-xs text-slate-500">{g.materials.join(", ")}</span>
                </td>
                <td className="px-3 py-2">
                  {g.listings}
                  {g.unclaimed_public > 0 && <span className="block text-xs text-slate-500">{g.unclaimed_public} from public data (unclaimed)</span>}
                </td>
                <td className="px-3 py-2">
                  {tonnesPerMonth(g.total_tonnes_per_month)}
                  {g.quantity_not_provided > 0 && <span className="block text-xs text-slate-500">+ {g.quantity_not_provided} with quantity not provided</span>}
                </td>
                <td className="px-3 py-2">
                  {rupeesPerTonne(g.avg_delivered_per_tonne)}
                  {g.avg_delivered_per_tonne !== null && (
                    <span className="block text-xs text-slate-500">
                      average of {g.priced_listings} priced {g.priced_listings === 1 ? "listing" : "listings"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {Number(g.nearest_road_km)} km{g.road_km_estimated && <span className="block text-xs text-slate-500">some distances estimated</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Within {data.radius_km} km in a straight line of {data.facility_name}. Assumption: freight {rupees(data.freight_rate_per_tonne_km)} per tonne per km.
        Delivered cost = listed price + freight. Estimated distances are straight line × 1.3 when road routing was unavailable.
        {data.capped && ` Only the nearest ${data.listings_considered} listings are included.`}
      </p>
    </div>
  );
}

/** Buyer: by-products within 50 km of one of their facilities, grouped by category. */
export function LocalResources() {
  const facilities = useApi<Facility[]>("/facilities");
  const [chosen, setChosen] = useState<number | null>(null);
  if (facilities.loading) return <Loading label="Loading your facilities…" />;
  if (facilities.error || !facilities.data) return <ErrorMessage message={facilities.error ?? "Could not load your facilities."} onRetry={facilities.reload} />;
  const list = facilities.data.filter((f) => f.location !== null);
  if (list.length === 0) return <Empty title="No facility with a map location">Add a location to your facility to see what is available nearby.</Empty>;
  const facilityId = chosen ?? list[0].id;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-slate-600">By-products listed near your facility, summed up by category. Companies must verify technical suitability.</p>
        {list.length > 1 && (
          <label className="text-sm">
            <span className="text-slate-700">Facility</span>
            <select value={facilityId} onChange={(e) => setChosen(Number(e.target.value))} className="ml-2 rounded-xl border border-slate-300 bg-white px-3 py-2">
              {list.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Resources key={facilityId} facilityId={facilityId} />
    </div>
  );
}

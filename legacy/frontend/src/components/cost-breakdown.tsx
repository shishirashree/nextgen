import { Clock, Route, TriangleAlert } from "lucide-react";
import type { CostBreakdown } from "@/lib/cost";
import { cn, duration, inr, km, shortInr } from "@/lib/format";

export function CostBreakdownView({
  cost,
  rate,
  quantity,
  loading,
  compact,
}: {
  cost: CostBreakdown;
  rate: number;
  quantity: number;
  loading?: boolean;
  compact?: boolean;
}) {
  if (loading) {
    return <div className="animate-pulse rounded-xl bg-mist/60 p-4 text-sm text-ink-muted">Calculating road route via OSRM…</div>;
  }
  if (!cost.available) {
    return (
      <div className="flex gap-2.5 rounded-xl border border-amber/25 bg-amber-50 p-3.5 text-sm text-[#7a5212]">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-semibold">Road route unavailable</p>
          <p className="text-xs">{cost.reason}. Delivered cost can&apos;t be estimated without a road distance — we don&apos;t substitute straight-line distance.</p>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("space-y-3", compact && "text-sm")}>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-paper p-3">
          <p className="flex items-center gap-1.5 text-[11px] text-ink-muted"><Route className="size-3.5" />Road distance</p>
          <p className="font-display text-lg font-bold tabular">{km(cost.road_distance_km)}</p>
        </div>
        <div className="rounded-xl bg-paper p-3">
          <p className="flex items-center gap-1.5 text-[11px] text-ink-muted"><Clock className="size-3.5" />Est. travel time</p>
          <p className="font-display text-lg font-bold tabular">{duration(cost.duration_min)}</p>
        </div>
      </div>
      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between"><dt className="text-ink-muted">Material price</dt><dd className="tabular">{inr(cost.material_price)}/t</dd></div>
        <div className="flex justify-between">
          <dt className="text-ink-muted">Freight ({km(cost.road_distance_km)} × ₹{rate}/t/km)</dt>
          <dd className="tabular">{inr(cost.freight_cost_per_tonne)}/t</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
          <dt>Est. delivered cost</dt>
          <dd className="tabular text-emerald-600">{inr(cost.delivered_cost_per_tonne)}/t</dd>
        </div>
        <div className="flex justify-between text-ink-muted">
          <dt>Total for {quantity.toLocaleString("en-IN")} t</dt>
          <dd className="tabular font-medium text-ink">{shortInr(cost.total_estimated_cost ?? 0)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function FreightControl({
  rate,
  onChange,
  isDefault,
}: {
  rate: number;
  onChange: (v: number) => void;
  isDefault?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Freight rate assumption</p>
        <div className="flex items-center gap-1 rounded-lg border border-line px-2 py-1">
          <span className="text-xs text-ink-muted">₹</span>
          <input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={rate}
            onChange={(e) => onChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
            className="w-12 bg-transparent text-right text-sm font-bold tabular focus:outline-none"
            aria-label="Freight rate in rupees per tonne per km"
          />
          <span className="text-xs text-ink-muted">/t/km</span>
        </div>
      </div>
      <input
        type="range"
        min={1}
        max={15}
        step={0.5}
        value={rate}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-3 w-full accent-emerald"
        aria-label="Freight rate slider"
      />
      <p className="mt-1 text-[11px] leading-snug text-ink-muted">
        <span className="font-semibold text-amber">Demonstration assumption{isDefault ? " (platform default)" : ""}.</span> Estimated freight is not a logistics quotation. Changes recalculate instantly and are saved to your profile.
      </p>
    </div>
  );
}

"use client";

import { Columns3, Info, RefreshCw, Send, TrendingDown, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { RoleGate } from "@/components/app-shell";
import { FreightControl } from "@/components/cost-breakdown";
import { QuoteDialog } from "@/components/quote-dialog";
import { MatchLabelBadge, ReviewBadge } from "@/components/status";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Notice, Skeleton } from "@/components/ui/states";
import { computeCost, FREIGHT_DISCLAIMER, toSnapshot, type CostBreakdown } from "@/lib/cost";
import { cn, duration, inr, km, shortInr, tonnes } from "@/lib/format";
import { useApi, useCompare, useFreightRate, useRoutes } from "@/lib/hooks";
import type { Listing, Match, Requirement } from "@/lib/types";

type Row = { m: Match; cost: CostBreakdown };

function CompareInner() {
  const params = useSearchParams();
  const router = useRouter();
  const cmp = useCompare();
  const reqs = useApi<Requirement[]>("/requirements/mine");
  const reqId = Number(params.get("req") ?? cmp.reqId ?? 0) || reqs.data?.[0]?.id || null;
  const idsParam = params.get("ids");
  const data = useApi<{ requirement: Requirement; matches: Match[] }>(reqId ? `/requirements/${reqId}/matches` : null);
  const { rate, setRate, isDefault } = useFreightRate();
  const [quoteFor, setQuoteFor] = useState<Listing | null>(null);

  const selectedIds = useMemo(() => {
    if (idsParam) return idsParam.split(",").map(Number).filter(Boolean);
    if (cmp.reqId === reqId && cmp.ids.length) return cmp.ids;
    return data.data?.matches.slice(0, 4).map((m) => m.listing.id) ?? [];
  }, [idsParam, cmp.reqId, cmp.ids, reqId, data.data]);

  // keep the compare tray in sync with the URL
  useEffect(() => {
    if (idsParam && reqId) cmp.set(reqId, idsParam.split(",").map(Number).filter(Boolean));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsParam, reqId]);

  const req = data.data?.requirement;
  const chosen = useMemo(
    () => (data.data?.matches ?? []).filter((m) => selectedIds.includes(m.listing.id)),
    [data.data, selectedIds],
  );
  const dests = useMemo(
    () => chosen.map((m) => ({ id: m.listing.id, lat: m.listing.facility.latitude, lng: m.listing.facility.longitude })),
    [chosen],
  );
  const { routes, loading: routing, error: routeErr, reload: reroute } = useRoutes(req ? { lat: req.latitude, lng: req.longitude } : null, dests, false);

  const rows: Row[] = chosen.map((m) => ({
    m,
    cost: computeCost(
      m.listing.price_per_tonne,
      routes[String(m.listing.id)] ?? (routeErr ? { id: m.listing.id, status: "unavailable", reason: routeErr } : undefined),
      rate ?? 0,
      req?.quantity_tonnes ?? 0,
    ),
  }));
  const priced = rows.filter((r) => r.cost.available);
  const best = priced.length ? priced.reduce((a, b) => (a.cost.delivered_cost_per_tonne! <= b.cost.delivered_cost_per_tonne! ? a : b)) : null;
  const cheapestMaterial = rows.length ? rows.reduce((a, b) => (a.m.listing.price_per_tonne <= b.m.listing.price_per_tonne ? a : b)) : null;
  const unavailableCount = rows.length - priced.length;

  const setIds = (ids: number[]) => {
    if (!reqId) return;
    router.replace(`/app/compare?req=${reqId}&ids=${ids.join(",")}`);
  };

  if (reqs.loading || (reqId && data.loading)) return <Skeleton className="h-[500px]" />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  if (!reqs.data?.length || !req) {
    return (
      <EmptyState
        icon={Columns3}
        title="Nothing to compare yet"
        description="Post a requirement and select suppliers from your AI matches to compare delivered costs side by side."
        action={<Button asChild><Link href="/app/discover">Post a requirement</Link></Button>}
      />
    );
  }

  const quantity = req.quantity_tonnes;
  const fields: { label: string; render: (r: Row) => React.ReactNode; hint?: string }[] = [
    { label: "Material", render: (r) => r.m.listing.name },
    { label: "Available quantity", render: (r) => <span className={cn(r.m.listing.quantity_tonnes < quantity && "text-amber")}>{tonnes(r.m.listing.quantity_tonnes)}</span> },
    { label: "Material price", render: (r) => `${inr(r.m.listing.price_per_tonne)}/t` },
    { label: "Road distance", hint: "OSRM", render: (r) => (routing ? "…" : r.cost.available ? km(r.cost.road_distance_km) : <span className="text-amber">Unavailable</span>) },
    { label: "Est. travel time", hint: "OSRM", render: (r) => (routing ? "…" : duration(r.cost.duration_min)) },
    { label: "Freight cost", hint: `₹${rate}/t/km`, render: (r) => (r.cost.available ? `${inr(r.cost.freight_cost_per_tonne)}/t` : "—") },
    {
      label: "Delivered cost / t",
      render: (r) =>
        r.cost.available ? (
          <span className={cn("font-display text-lg font-bold", best?.m.id === r.m.id ? "text-emerald-600" : "text-ink")}>{inr(r.cost.delivered_cost_per_tonne)}</span>
        ) : (
          "—"
        ),
    },
    { label: `Total for ${tonnes(quantity)}`, render: (r) => (r.cost.available ? <span className="font-semibold">{shortInr(r.cost.total_estimated_cost!)}</span> : "—") },
    { label: "Match score", render: (r) => <span className="font-display font-bold">{Math.round(r.m.score)}</span> },
    { label: "Match label", render: (r) => <MatchLabelBadge label={r.m.label} /> },
    {
      label: "Missing specifications",
      render: (r) =>
        r.m.missing_info.length ? (
          <ul className="space-y-0.5 text-xs text-ink-muted">{r.m.missing_info.map((x) => <li key={x}>• {x}</li>)}</ul>
        ) : (
          <span className="text-xs text-ink-muted">None flagged</span>
        ),
    },
    { label: "Technical review", render: (r) => <ReviewBadge status={r.m.listing.review_status} /> },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Supplier comparison"
        title="Compare the true estimated sourcing cost"
        description="Material price plus road freight, side by side. Lowest estimated delivered cost is highlighted."
        actions={
          <Select
            value={req.id}
            onChange={(e) => router.replace(`/app/compare?req=${e.target.value}`)}
            className="w-auto min-w-64"
            aria-label="Requirement"
          >
            {reqs.data.map((r) => <option key={r.id} value={r.id}>{r.material_text} · {tonnes(r.quantity_tonnes)} · {r.location_name.split(",")[0]}</option>)}
          </Select>
        }
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_340px]">
        {best ? (
          <Card className="flex flex-col justify-between gap-4 border-emerald/40 bg-gradient-to-br from-white to-emerald-50/70 p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald text-white"><Trophy className="size-6" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">Lowest estimated delivered cost</p>
                <p className="mt-0.5 text-lg font-bold">{best.m.listing.facility.name}</p>
                <p className="text-sm text-ink-muted">
                  {inr(best.cost.delivered_cost_per_tonne)}/t delivered · {shortInr(best.cost.total_estimated_cost!)} for {tonnes(quantity)}
                </p>
                {cheapestMaterial && cheapestMaterial.m.id !== best.m.id && cheapestMaterial.cost.available && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink">
                    <TrendingDown className="size-3.5 text-emerald-600" />
                    Cheaper than the lowest-price material ({cheapestMaterial.m.listing.facility.name}, {inr(cheapestMaterial.m.listing.price_per_tonne)}/t) by{" "}
                    <span className="font-semibold">{inr(cheapestMaterial.cost.delivered_cost_per_tonne! - best.cost.delivered_cost_per_tonne!)}/t</span> once freight is included.
                  </p>
                )}
                {best.m.label !== "Potential Match" && (
                  <p className="mt-1.5 text-xs text-amber">Note: this supplier is labelled “{best.m.label}”. Verify specifications before committing.</p>
                )}
              </div>
            </div>
            <Button onClick={() => setQuoteFor(best.m.listing)} className="shrink-0"><Send /> Request a Quote</Button>
          </Card>
        ) : (
          <Card className="p-5">
            <p className="text-sm text-ink-muted">{routing ? "Calculating road routes via OSRM…" : rows.length ? "Road routes are unavailable, so delivered cost can't be estimated right now." : "Select suppliers below to compare."}</p>
            {!routing && rows.length > 0 && <Button variant="outline" size="sm" className="mt-3" onClick={reroute}><RefreshCw /> Retry routing</Button>}
          </Card>
        )}
        {rate != null && <FreightControl rate={rate} onChange={setRate} isDefault={isDefault} />}
      </div>

      {unavailableCount > 0 && !routing && (
        <Notice tone="warn" className="mb-4">
          Road routing is unavailable for {unavailableCount} supplier{unavailableCount > 1 ? "s" : ""}. They are excluded from cost ranking — we never substitute straight-line distance.{" "}
          <button className="font-semibold underline" onClick={reroute}>Retry</button>
        </Notice>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={Columns3} title="No suppliers selected" description="Pick suppliers from the list below or from your AI matches." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-44 bg-white p-4 text-left align-bottom text-xs font-semibold uppercase tracking-wider text-ink-muted">Supplier</th>
                {rows.map((r) => (
                  <th key={r.m.id} className={cn("min-w-52 p-4 text-left align-top", best?.m.id === r.m.id && "bg-emerald-50/70")}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {best?.m.id === r.m.id && (
                          <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-emerald px-2 py-0.5 text-[11px] font-semibold text-white"><Trophy className="size-3" /> Lowest delivered</span>
                        )}
                        <Link href={`/app/listings/${r.m.listing.id}`} className="block font-semibold text-ink hover:text-emerald-600">{r.m.listing.facility.name}</Link>
                        <p className="text-xs font-normal text-ink-muted">{r.m.listing.supplier.organization} {r.m.listing.is_demo && <DemoBadge className="ml-1" />}</p>
                      </div>
                      <button onClick={() => setIds(selectedIds.filter((x) => x !== r.m.listing.id))} className="rounded-md p-1 text-ink-muted hover:bg-mist" aria-label="Remove from comparison">
                        <X className="size-4" />
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.label} className="border-t border-line">
                  <th className="sticky left-0 z-10 bg-white p-4 text-left align-top font-medium text-ink-muted">
                    {f.label}
                    {f.hint && <span className="block text-[11px] font-normal">{f.hint}</span>}
                  </th>
                  {rows.map((r) => (
                    <td key={r.m.id} className={cn("p-4 align-top tabular", best?.m.id === r.m.id && "bg-emerald-50/70")}>{f.render(r)}</td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-line">
                <th className="sticky left-0 bg-white p-4" />
                {rows.map((r) => (
                  <td key={r.m.id} className={cn("p-4", best?.m.id === r.m.id && "bg-emerald-50/70")}>
                    <Button size="sm" variant={best?.m.id === r.m.id ? "primary" : "outline"} onClick={() => setQuoteFor(r.m.listing)} className="w-full">
                      <Send /> Request a Quote
                    </Button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </Card>
      )}

      {data.data && data.data.matches.length > rows.length && (
        <div className="mt-6">
          <p className="mb-2 text-sm font-semibold">Add more potential matches</p>
          <div className="flex flex-wrap gap-2">
            {data.data.matches
              .filter((m) => !selectedIds.includes(m.listing.id))
              .map((m) => (
                <Button key={m.id} variant="outline" size="sm" disabled={selectedIds.length >= 4} onClick={() => setIds([...selectedIds, m.listing.id])}>
                  + {m.listing.facility.name} <span className="text-ink-muted">· {Math.round(m.score)}</span>
                </Button>
              ))}
          </div>
          {selectedIds.length >= 4 && <p className="mt-1.5 text-xs text-ink-muted">Compare up to 4 suppliers at a time.</p>}
        </div>
      )}

      <Notice icon={Info} tone="neutral" className="mt-6">
        Freight per tonne = OSRM road distance × freight rate. Delivered cost = material price + freight. Total = delivered cost × required quantity. {FREIGHT_DISCLAIMER} Match results are preliminary and do not certify compatibility, safety or compliance.
      </Notice>

      {quoteFor && (
        <QuoteDialog
          open={!!quoteFor}
          onOpenChange={(v) => !v && setQuoteFor(null)}
          listing={quoteFor}
          requirementId={req.id}
          defaultQuantity={req.quantity_tonnes}
          defaultApplication={req.application}
          snapshot={(() => {
            const row = rows.find((r) => r.m.listing.id === quoteFor.id);
            return row?.cost.available ? toSnapshot(row.cost, rate ?? 0, quoteFor.facility.name) : null;
          })()}
        />
      )}
    </>
  );
}

export default function ComparePage() {
  return (
    <RoleGate roles={["buyer"]}>
      <Suspense>
        <CompareInner />
      </Suspense>
    </RoleGate>
  );
}

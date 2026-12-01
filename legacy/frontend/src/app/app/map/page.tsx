"use client";

import { Columns3, Factory, Layers, MapPin, Navigation, Search, Send, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CostBreakdownView, FreightControl } from "@/components/cost-breakdown";
import type { MapMarker } from "@/components/map/map-view";
import { QuoteDialog } from "@/components/quote-dialog";
import { MatchLabelBadge, ReviewBadge } from "@/components/status";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Slider } from "@/components/ui/slider";
import { ErrorState, Notice } from "@/components/ui/states";
import { useAuth } from "@/lib/auth";
import { computeCost, toSnapshot } from "@/lib/cost";
import { cn, inr, km, tonnes } from "@/lib/format";
import { useApi, useCompare, useFreightRate, useMeta, useRoutes } from "@/lib/hooks";
import type { Category, Facility, Listing, Match, Requirement } from "@/lib/types";

const MapView = dynamic(() => import("@/components/map/map-view").then((m) => m.MapView), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-mist" />,
});

function MapInner() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const meta = useMeta();
  const isBuyer = user?.role === "buyer";
  const reqId = params.get("req") ? Number(params.get("req")) : null;
  const [selected, setSelected] = useState<number | null>(params.get("focus") ? Number(params.get("focus")) : null);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [qApplied, setQApplied] = useState(params.get("q") ?? "");
  const [cat, setCat] = useState("");
  const [originName, setOriginName] = useState("Kunigal, Karnataka");
  const [radius, setRadius] = useState(150);
  const [showFacilities, setShowFacilities] = useState(true);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const { rate, setRate, isDefault } = useFreightRate();
  const cmp = useCompare();

  const reqs = useApi<Requirement[]>(isBuyer ? "/requirements/mine" : null);
  const cats = useApi<Category[]>("/categories");
  const matchData = useApi<{ requirement: Requirement; matches: Match[] }>(reqId ? `/requirements/${reqId}/matches` : null);
  const place = meta?.places.find((p) => p.name === originName);

  const listingsPath = useMemo(() => {
    if (reqId || !meta) return null;
    const sp = new URLSearchParams();
    if (qApplied.trim()) sp.set("q", qApplied.trim());
    if (cat) sp.set("category", cat);
    if (place) {
      sp.set("near_lat", String(place.lat));
      sp.set("near_lng", String(place.lng));
      sp.set("radius_km", String(radius));
    }
    return `/listings?${sp}`;
  }, [reqId, meta, qApplied, cat, place, radius]);
  const listings = useApi<Listing[]>(listingsPath);
  const facilities = useApi<Facility[]>("/facilities");

  const requirement = reqId ? matchData.data?.requirement : null;
  const matchByListing = useMemo(() => new Map(matchData.data?.matches.map((m) => [m.listing.id, m]) ?? []), [matchData.data]);
  const items: Listing[] = useMemo(
    () => (reqId ? matchData.data?.matches.map((m) => m.listing) ?? [] : listings.data ?? []),
    [reqId, matchData.data, listings.data],
  );
  const origin = requirement
    ? { lat: requirement.latitude, lng: requirement.longitude, name: requirement.location_name }
    : place
      ? { lat: place.lat, lng: place.lng, name: place.name }
      : null;
  const quantity = requirement?.quantity_tonnes ?? 500;
  const sel = items.find((l) => l.id === selected) ?? null;

  useEffect(() => {
    if (selected && items.length && !items.some((l) => l.id === selected)) setSelected(null);
  }, [items, selected]);

  const dests = useMemo(() => (sel ? [{ id: sel.id, lat: sel.facility.latitude, lng: sel.facility.longitude }] : []), [sel]);
  const { routes, loading: routing, error: routeErr } = useRoutes(origin && sel ? { lat: origin.lat, lng: origin.lng } : null, dests, true);
  const route = sel ? routes[String(sel.id)] : undefined;
  const cost = sel && rate != null ? computeCost(sel.price_per_tonne, route ?? (routeErr ? { id: sel.id, status: "unavailable", reason: routeErr } : undefined), rate, quantity) : null;

  const markers: MapMarker[] = useMemo(() => {
    const ms: MapMarker[] = [];
    const listingFacilityIds = new Set(items.map((l) => l.facility.id));
    if (showFacilities && facilities.data) {
      facilities.data
        .filter((f) => !listingFacilityIds.has(f.id))
        .forEach((f) => ms.push({ id: `f-${f.id}`, lat: f.latitude, lng: f.longitude, kind: "facility", title: f.name, subtitle: f.industry_type }));
    }
    // group listings at same facility: one marker per listing, slight offset to avoid exact overlap
    const seen = new Map<number, number>();
    items.forEach((l, i) => {
      const n = seen.get(l.facility.id) ?? 0;
      seen.set(l.facility.id, n + 1);
      ms.push({
        id: `l-${l.id}`,
        lat: l.facility.latitude + n * 0.006,
        lng: l.facility.longitude + n * 0.006,
        kind: "supplier",
        title: `${l.name} — ${l.facility.name}`,
        subtitle: `${tonnes(l.quantity_tonnes)} · ${inr(l.price_per_tonne)}/t`,
        selected: l.id === selected,
        badge: reqId ? String(i + 1) : undefined,
      });
    });
    if (origin) ms.push({ id: "origin", lat: origin.lat, lng: origin.lng, kind: "buyer", title: requirement ? `Delivery point: ${origin.name}` : `Reference location: ${origin.name}` });
    return ms;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, facilities.data, showFacilities, selected, origin?.lat, origin?.lng, reqId]);

  const fitKey = `${reqId}|${listingsPath}|${items.length}`;
  const loadErr = matchData.error || listings.error;

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100vh-4rem)] flex-col sm:-mx-6 lg:-my-8 lg:flex-row">
      {/* side panel */}
      <aside className="order-2 flex max-h-[55vh] flex-col border-t border-line bg-white lg:order-1 lg:max-h-none lg:w-[400px] lg:border-r lg:border-t-0">
        <div className="space-y-3 border-b border-line p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-bold">Explore map</h1>
            <button onClick={() => setShowFacilities(!showFacilities)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium", showFacilities ? "bg-forest text-white" : "bg-mist text-ink-muted")}>
              <Layers className="size-3.5" /> All facilities
            </button>
          </div>
          {isBuyer && (
            <Select
              value={reqId ?? ""}
              onChange={(e) => {
                setSelected(null);
                router.replace(e.target.value ? `/app/map?req=${e.target.value}` : "/app/map");
              }}
            >
              <option value="">Explore all listings</option>
              {reqs.data?.map((r) => (
                <option key={r.id} value={r.id}>Matches for: {r.material_text} · {tonnes(r.quantity_tonnes)} · {r.location_name.split(",")[0]}</option>
              ))}
            </Select>
          )}
          {!reqId && (
            <>
              <form onSubmit={(e) => { e.preventDefault(); setQApplied(q); }} className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                <Input className="pl-9" placeholder="Search material, e.g. fly ash" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setQApplied(q)} />
              </form>
              <div className="grid grid-cols-2 gap-2">
                <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
                  <option value="">All categories</option>
                  {cats.data?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </Select>
                <Select value={originName} onChange={(e) => setOriginName(e.target.value)} aria-label="Reference location">
                  <option value="">No reference point</option>
                  {meta?.places.map((p) => <option key={p.name} value={p.name}>{p.name.split(",")[0]}</option>)}
                </Select>
              </div>
              {place && (
                <div>
                  <div className="mb-1.5 flex justify-between text-xs"><span className="text-ink-muted">Distance filter</span><span className="font-semibold tabular">{radius} km</span></div>
                  <Slider label="Distance filter" value={radius} min={10} max={400} step={10} onChange={setRadius} />
                </div>
              )}
            </>
          )}
          {requirement && (
            <p className="text-xs text-ink-muted">
              {items.length} potential matches within {requirement.radius_km} km of {requirement.location_name}. Numbered by match rank.
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loadErr ? (
            <div className="p-4"><ErrorState message={loadErr} /></div>
          ) : sel ? (
            <div className="space-y-4 p-4">
              <button onClick={() => setSelected(null)} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink"><X className="size-3.5" /> Back to list</button>
              <div>
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="green">{sel.category.name}</Badge>
                  {matchByListing.get(sel.id) && <MatchLabelBadge label={matchByListing.get(sel.id)!.label} />}
                  {sel.is_demo && <DemoBadge />}
                </div>
                <Link href={`/app/listings/${sel.id}`} className="text-base font-semibold hover:text-emerald-600">{sel.name}</Link>
                <p className="text-sm text-ink-muted">{sel.facility.name}</p>
                <p className="text-xs text-ink-muted">{sel.supplier.organization}</p>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl border border-line p-2.5"><dt className="text-[11px] text-ink-muted">Available</dt><dd className="font-display font-bold tabular">{tonnes(sel.quantity_tonnes)}</dd></div>
                <div className="rounded-xl border border-line p-2.5"><dt className="text-[11px] text-ink-muted">Material price</dt><dd className="font-display font-bold tabular">{inr(sel.price_per_tonne)}/t</dd></div>
              </dl>
              <ReviewBadge status={sel.review_status} />
              {origin ? (
                <>
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"><Navigation className="size-3.5" /> Route from {origin.name.split(",")[0]}</p>
                    {cost && <CostBreakdownView cost={cost} rate={rate ?? 0} quantity={quantity} loading={routing} />}
                    {route?.status === "ok" && <p className="mt-2 text-[11px] text-ink-muted">Live road route from OSRM ({meta?.routing.base_url.replace("https://", "")}).</p>}
                  </div>
                  {rate != null && <FreightControl rate={rate} onChange={setRate} isDefault={isDefault} />}
                </>
              ) : (
                <Notice tone="neutral">Choose a reference location to calculate the road route and delivered cost.</Notice>
              )}
              {isBuyer && (
                <div className="flex flex-col gap-2">
                  <Button onClick={() => setQuoteOpen(true)}><Send /> Request a quote</Button>
                  {reqId && (
                    <Button variant="outline" onClick={() => cmp.toggle(reqId, sel.id)}>
                      <Columns3 /> {cmp.reqId === reqId && cmp.ids.includes(sel.id) ? "Remove from comparison" : "Add to comparison"}
                    </Button>
                  )}
                  {reqId && cmp.reqId === reqId && cmp.ids.length > 0 && (
                    <Button asChild variant="subtle"><Link href={`/app/compare?req=${reqId}&ids=${cmp.ids.join(",")}`}>Open comparison ({cmp.ids.length})</Link></Button>
                  )}
                </div>
              )}
              {isBuyer && quoteOpen && (
                <QuoteDialog
                  open={quoteOpen}
                  onOpenChange={setQuoteOpen}
                  listing={sel}
                  requirementId={reqId}
                  defaultQuantity={requirement?.quantity_tonnes}
                  defaultApplication={requirement?.application}
                  snapshot={cost?.available ? toSnapshot(cost, rate ?? 0, sel.supplier.organization) : null}
                />
              )}
            </div>
          ) : items.length === 0 && !(matchData.loading || listings.loading) ? (
            <p className="p-6 text-center text-sm text-ink-muted">No listings match these filters.</p>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((l, i) => {
                const m = matchByListing.get(l.id);
                return (
                  <li key={l.id}>
                    <button onClick={() => setSelected(l.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-paper">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-emerald text-[11px] font-bold text-white">
                        {reqId ? i + 1 : <Factory className="size-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{l.name}</span>
                        <span className="block truncate text-xs text-ink-muted">{l.facility.name}</span>
                        <span className="mt-1 flex flex-wrap gap-x-3 text-xs tabular text-ink-muted">
                          <span>{tonnes(l.quantity_tonnes)}</span>
                          <span>{inr(l.price_per_tonne)}/t</span>
                          {(m?.straight_line_km ?? l.straight_line_km) != null && <span>{km(m?.straight_line_km ?? l.straight_line_km)} straight</span>}
                        </span>
                      </span>
                      {m && <span className="font-display text-sm font-bold tabular text-emerald-600">{Math.round(m.score)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* map */}
      <div className="relative order-1 min-h-[45vh] flex-1 lg:order-2">
        <div className="absolute inset-0">
        <MapView
          className="h-full w-full"
          markers={markers}
          route={route?.status === "ok" ? route.geometry ?? null : null}
          radius={requirement ? { lat: requirement.latitude, lng: requirement.longitude, km: requirement.radius_km } : place && !reqId ? { lat: place.lat, lng: place.lng, km: radius } : null}
          onMarkerClick={(id) => id.startsWith("l-") && setSelected(Number(id.slice(2)))}
          fitKey={fitKey}
        />
        </div>
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1.5 rounded-xl bg-white/95 p-3 text-xs shadow-card">
          <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-forest ring-2 ring-white" /> {requirement ? "Buyer delivery point" : "Reference location"}</span>
          <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-emerald ring-2 ring-white" /> Supplier listing</span>
          {showFacilities && <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-ink-muted ring-2 ring-white" /> Other industrial facility</span>}
          <span className="mt-1 max-w-48 text-[10px] leading-tight text-ink-muted"><MapPin className="mr-0.5 inline size-3" />Demo facilities use approximate sample coordinates near each town.</span>
        </div>
      </div>
    </div>
  );
}

export default function MapPage() {
  return (
    <Suspense>
      <MapInner />
    </Suspense>
  );
}

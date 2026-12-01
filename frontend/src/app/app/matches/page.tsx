"use client";

import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  Columns3,
  Factory,
  Filter,
  Info,
  ListChecks,
  Map,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { RoleGate } from "@/components/app-shell";
import { MatchLabelBadge, ReviewBadge, ScoreRing } from "@/components/status";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Notice, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { cn, inr, km, timeAgo, tonnes } from "@/lib/format";
import { useApi, useCompare } from "@/lib/hooks";
import type { Listing, Match, Requirement, WeightKey } from "@/lib/types";

const WEIGHT_LABEL: Record<WeightKey, string> = {
  category: "Material / category",
  quantity: "Quantity",
  specification: "Specifications",
  price: "Price",
  location: "Location",
};

function Breakdown({ m }: { m: Match }) {
  return (
    <div className="space-y-2">
      {(Object.keys(WEIGHT_LABEL) as WeightKey[]).map((k) => {
        const b = m.breakdown[k];
        if (!b) return null;
        return (
          <div key={k} className="grid grid-cols-[110px_1fr_64px] items-center gap-2 text-xs">
            <span className="text-ink-muted">{WEIGHT_LABEL[k]}</span>
            <div className="h-1.5 overflow-hidden rounded-full bg-mist">
              <div className="h-full rounded-full bg-emerald transition-all duration-700" style={{ width: `${b.value * 100}%` }} />
            </div>
            <span className="text-right tabular text-ink-muted">
              {b.points.toFixed(1)} / {((b.weight / Object.values(m.breakdown).reduce((s, x) => s + x.weight, 0)) * 100).toFixed(0)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function MatchCard({ m, req, rank, saved, onSave }: { m: Match; req: Requirement; rank: number; saved: boolean; onSave: () => void }) {
  const l = m.listing;
  const cmp = useCompare();
  const inCompare = cmp.reqId === req.id && cmp.ids.includes(l.id);
  const [open, setOpen] = useState(rank <= 2);
  const norm = l.ai_normalized;

  return (
    <Card className="animate-fade-up overflow-hidden" style={{ animationDelay: `${rank * 50}ms` }}>
      <div className="flex flex-col gap-5 p-5 md:flex-row">
        <div className="flex items-start gap-4 md:w-[42%]">
          <ScoreRing score={m.score} />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <MatchLabelBadge label={m.label} />
              {l.is_demo && <DemoBadge />}
            </div>
            <Link href={`/app/listings/${l.id}`} className="block font-semibold text-ink hover:text-emerald-600">{l.name}</Link>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-muted"><Factory className="size-3.5 shrink-0" />{l.facility.name}</p>
            <p className="flex items-center gap-1.5 text-xs text-ink-muted"><MapPin className="size-3.5 shrink-0" />{l.facility.city} · {km(m.straight_line_km)} straight-line</p>
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-3 gap-2 self-start rounded-xl bg-paper p-3 text-center">
          <div><dt className="text-[11px] text-ink-muted">Available</dt><dd className="font-display font-bold tabular">{tonnes(l.quantity_tonnes)}</dd></div>
          <div><dt className="text-[11px] text-ink-muted">Material price</dt><dd className="font-display font-bold tabular">{inr(l.price_per_tonne)}/t</dd></div>
          <div><dt className="text-[11px] text-ink-muted">Technical status</dt><dd className="mt-0.5"><ReviewBadge status={l.review_status} /></dd></div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-paper/50 px-5 py-3">
        <Button size="sm" variant={inCompare ? "dark" : "outline"} onClick={() => cmp.toggle(req.id, l.id)}>
          {inCompare ? <Check /> : <Columns3 />} {inCompare ? "In comparison" : "Add to compare"}
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href={`/app/map?req=${req.id}&focus=${l.id}`}><Map /> Route & cost</Link>
        </Button>
        <Button size="sm" variant="ghost" onClick={onSave}>
          {saved ? <BookmarkCheck className="text-emerald-600" /> : <Bookmark />} {saved ? "Saved" : "Save"}
        </Button>
        <button onClick={() => setOpen(!open)} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
          {open ? "Hide" : "Show"} explanation <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="grid gap-6 border-t border-line p-5 lg:grid-cols-3">
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"><ListChecks className="size-4" /> Why it matched</p>
            <ul className="space-y-1.5">
              {m.reasons.map((r) => (
                <li key={r} className="flex gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{r}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"><AlertTriangle className="size-4" /> Missing information</p>
            {m.missing_info.length ? (
              <ul className="space-y-1.5">
                {m.missing_info.map((r) => (
                  <li key={r} className="flex gap-2 text-sm text-ink"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber" />{r}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Core specifications provided by supplier. Values are supplier-reported and unverified.</p>
            )}
            {norm && (
              <div className="mt-4 rounded-xl border border-line p-3 text-xs">
                <p className="font-semibold text-ink">Normalised interpretation <span className="font-normal text-ink-muted">· {norm.engine}</span></p>
                <p className="mt-1 text-ink-muted">
                  {norm.material_name} · {norm.material_group}
                  {norm.source_process ? ` · ${norm.source_process}` : ""}
                  {norm.physical_form ? ` · ${norm.physical_form}` : ""} · confidence {norm.confidence}
                </p>
                {l.description && <p className="mt-2 italic text-ink-muted">“{l.description}”</p>}
              </div>
            )}
          </div>
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted"><Sparkles className="size-4" /> Score breakdown</p>
            <Breakdown m={m} />
            <p className="mt-3 text-[11px] text-ink-muted">Points earned / maximum per weighted criterion. Weights are configurable in Settings.</p>
          </div>
        </div>
      )}
    </Card>
  );
}

function Results({ reqId }: { reqId: number }) {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<{ requirement: Requirement; matches: Match[] }>(`/requirements/${reqId}/matches`);
  const saved = useApi<Listing[]>("/saved");
  const cmp = useCompare();
  const [rerunning, setRerunning] = useState(false);
  const [showExcluded, setShowExcluded] = useState(false);

  if (loading) return <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  const { requirement: r, matches } = data;
  const savedIds = new Set(saved.data?.map((l) => l.id));
  const s = r.match_summary;
  const compareCount = cmp.reqId === r.id ? cmp.ids.length : 0;

  const toggleSave = async (id: number) => {
    try {
      await api(`/saved/${id}`, { method: savedIds.has(id) ? "DELETE" : "POST" });
      saved.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const rerun = async () => {
    setRerunning(true);
    try {
      await api(`/requirements/${r.id}/match`, { method: "POST" });
      await reload();
      toast.success("Matching re-run with your current weights");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRerunning(false);
    }
  };

  const del = async () => {
    if (!confirm("Delete this requirement and its match results?")) return;
    await api(`/requirements/${r.id}`, { method: "DELETE" });
    toast.success("Requirement deleted");
    router.push("/app/matches");
  };

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold">{r.material_text}</h2>
              {r.category && <Badge tone="green">{r.category.name}</Badge>}
              {r.is_demo && <DemoBadge />}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {tonnes(r.quantity_tonnes)} · {r.max_price_per_tonne ? `≤ ${inr(r.max_price_per_tonne)}/t` : "no price cap"} · {r.location_name} · within {r.radius_km} km
              {r.application ? ` · ${r.application}` : ""}
            </p>
            {Object.keys(r.required_specs).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(r.required_specs).map(([k, v]) => (
                  <Badge key={k} tone="grey">{k.replace(/_pct_(max|min)$/, "").replace("_", " ")} {k.endsWith("_max") ? "≤" : "≥"} {v}%</Badge>
                ))}
              </div>
            )}
            {r.ai_normalized && (
              <p className="mt-2 text-xs text-ink-muted">
                Interpreted as <span className="font-semibold text-ink">{r.ai_normalized.material_name}</span> by {r.ai_normalized.engine}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={rerun} loading={rerunning}><RefreshCw /> Re-run</Button>
            <Button size="sm" variant="ghost" onClick={del} aria-label="Delete requirement"><Trash2 /></Button>
          </div>
        </div>
        {s && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-4 text-sm">
            <span><span className="font-display font-bold tabular">{s.evaluated}</span> <span className="text-ink-muted">listings evaluated</span></span>
            <span><span className="font-display font-bold tabular text-emerald-600">{s.matched}</span> <span className="text-ink-muted">potential matches</span></span>
            <button className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" onClick={() => setShowExcluded(!showExcluded)}>
              <Filter className="size-4" /><span className="font-display font-bold tabular text-ink">{s.excluded.length}</span> same-material listings filtered out
              <ChevronDown className={cn("size-4 transition", showExcluded && "rotate-180")} />
            </button>
            {s.run_at && <span className="text-xs text-ink-muted">Run {timeAgo(s.run_at)}</span>}
          </div>
        )}
        {showExcluded && s && (
          <ul className="mt-3 space-y-1.5 rounded-xl bg-paper p-3 text-sm">
            {s.excluded.length === 0 && <li className="text-ink-muted">None.</li>}
            {s.excluded.map((e) => (
              <li key={e.listing_id} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
                <span><span className="font-medium">{e.listing_name}</span> <span className="text-ink-muted">· {e.facility_name}</span></span>
                <span className="text-ink-muted">{e.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Notice icon={Info} tone="neutral">
        Matches are <span className="font-semibold text-ink">preliminary recommendations</span>. SymbioMatch never certifies chemical compatibility, safety or regulatory compliance — verify materials through testing and the applicable approvals before use.
      </Notice>

      {compareCount > 0 && (
        <div className="sticky top-20 z-10 flex items-center justify-between gap-3 rounded-2xl bg-forest px-5 py-3 text-white shadow-pop">
          <p className="text-sm"><span className="font-bold">{compareCount}</span> supplier{compareCount > 1 ? "s" : ""} selected for comparison</p>
          <Button asChild size="sm"><Link href={`/app/compare?req=${r.id}&ids=${cmp.ids.join(",")}`}><Columns3 /> Compare delivered cost</Link></Button>
        </div>
      )}

      {matches.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No potential matches found"
          description="No active listing passed every filter. Check the filtered-out list above, then try a wider radius, a higher price cap, allowing partial supply, or including related materials."
          action={<Button asChild><Link href="/app/discover">Adjust requirement</Link></Button>}
        />
      ) : (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink-muted">Ranked by match score</p>
            <Button size="sm" variant="subtle" onClick={() => cmp.set(r.id, matches.slice(0, 4).map((m) => m.listing.id))}>
              <Columns3 /> Compare top {Math.min(4, matches.length)}
            </Button>
          </div>
          {matches.map((m, i) => (
            <MatchCard key={m.id} m={m} req={r} rank={i} saved={savedIds.has(m.listing.id)} onSave={() => toggleSave(m.listing.id)} />
          ))}
        </>
      )}
    </div>
  );
}

function MatchesInner() {
  const params = useSearchParams();
  const router = useRouter();
  const reqParam = params.get("req");
  const { data: reqs, loading, error, reload } = useApi<Requirement[]>("/requirements/mine");
  const reqId = reqParam ? Number(reqParam) : reqs?.[0]?.id;

  useEffect(() => {
    if (!reqParam && reqs?.length) router.replace(`/app/matches?req=${reqs[0].id}`);
  }, [reqParam, reqs, router]);

  return (
    <>
      <PageHeader
        eyebrow="AI-assisted matching"
        title="Potential matches"
        description="Hybrid engine: description normalisation → deterministic filters → explainable weighted score."
        actions={<Button asChild><Link href="/app/discover"><Plus /> New requirement</Link></Button>}
      />
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading ? (
        <Skeleton className="h-96" />
      ) : !reqs?.length ? (
        <EmptyState
          icon={Sparkles}
          title="Post your first requirement"
          description="Tell us what you need — e.g. 500 tonnes of fly ash near Kunigal — and we'll rank potential suppliers."
          action={<Button asChild><Link href="/app/discover">Post a requirement</Link></Button>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="space-y-2">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">Your requirements</p>
            {reqs.map((r) => (
              <Link
                key={r.id}
                href={`/app/matches?req=${r.id}`}
                className={cn(
                  "block rounded-xl border px-3.5 py-3 transition",
                  r.id === reqId ? "border-emerald bg-white shadow-card ring-4 ring-emerald/10" : "border-line bg-white/60 hover:bg-white",
                )}
              >
                <p className="truncate text-sm font-semibold">{r.material_text}</p>
                <p className="truncate text-xs text-ink-muted">{tonnes(r.quantity_tonnes)} · {r.location_name.split(",")[0]} · {r.match_count} matches</p>
              </Link>
            ))}
          </div>
          <div>{reqId && <Results key={reqId} reqId={reqId} />}</div>
        </div>
      )}
    </>
  );
}

export default function MatchesPage() {
  return (
    <RoleGate roles={["buyer"]}>
      <Suspense>
        <MatchesInner />
      </Suspense>
    </RoleGate>
  );
}

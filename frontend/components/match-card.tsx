"use client";

import { CircleCheck, CircleHelp, ExternalLink, Route, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { forwardRef, useState } from "react";
import { CompanyBadge, HazardBadge, NoLabReportBadge } from "@/components/badges";
import { savingText } from "@/components/savings";
import { SourceLink } from "@/components/source-link";
import { useToast } from "@/components/toast";
import { Chip, MaterialBanner, MaterialChip, ScoreRing, btn } from "@/components/ui";
import { api } from "@/lib/api";
import { hours, km, rupees, tonnesPerMonth, trustText } from "@/lib/format";
import type { Match, MatchReason } from "@/lib/types";

const REASON: Record<MatchReason["kind"], { icon: typeof CircleCheck; label: string; style: string; iconStyle: string }> = {
  good: { icon: CircleCheck, label: "Good:", style: "text-slate-800", iconStyle: "text-brand-600" },
  verify: { icon: CircleHelp, label: "To verify:", style: "text-slate-800", iconStyle: "text-slate-500" },
  warning: { icon: TriangleAlert, label: "Warning:", style: "text-accent-800", iconStyle: "text-accent-500" },
};

/** Reasons as a checklist: ✓ good, ? to verify, ! warning. */
export function ReasonList({ reasons }: { reasons: MatchReason[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {reasons.map((r) => {
        const s = REASON[r.kind];
        return (
          <li key={r.text} className={`flex gap-2 ${s.style}`}>
            <s.icon aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 ${s.iconStyle}`} />
            <span>
              <span className="sr-only">{s.label} </span>
              {r.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Warnings always show; then the first reasons up to three in all. */
export function topReasons(reasons: MatchReason[]): MatchReason[] {
  const warnings = reasons.filter((r) => r.kind === "warning");
  return [...warnings, ...reasons.filter((r) => r.kind !== "warning").slice(0, Math.max(0, 3 - warnings.length))];
}

export function deliveredText(m: Match): string {
  return m.cost.delivered_per_tonne === null ? "Price on request" : `${rupees(m.cost.delivered_per_tonne)} / tonne`;
}

export function roadText(m: Match): string {
  return m.route.estimated ? `${km(m.route.road_km)} (estimated — routing unavailable)` : km(m.route.road_km);
}

export function specFitText(m: Match): string {
  const { met, unknown, total } = m.spec_fit;
  if (total === 0) return "No ranges set";
  return unknown === 0 ? `${met} of ${total} met` : `${met} of ${total} met, ${unknown} to verify`;
}

export type OnRequested = (listingId: number, enquiryId: number) => void;

/** "Request quote" opens a deal room; unclaimed public profiles get an invite link instead. */
export function QuoteAction({ match, requirementId, onRequested }: { match: Match; requirementId: number; onRequested: OnRequested }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  if (!match.company_claimed || match.listing_status === "unclaimed_public") {
    const invite = async () => {
      const link = `${window.location.origin}/profile#company-${match.company_id}`;
      try {
        await navigator.clipboard.writeText(link);
        setMessage("Claim link copied. Send it to the company.");
      } catch {
        setMessage(`Copy this claim link: ${link}`);
      }
    };
    return (
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled className="cursor-not-allowed rounded-full bg-slate-200 px-4 py-2 text-sm font-medium text-slate-600" title="This company hasn't joined SymbioMatch yet">
            Request quote
          </button>
          <button onClick={invite} className={btn.outline}>
            Invite this company
          </button>
        </div>
        {message && <p className="mt-1 break-all text-xs text-slate-600">{message}</p>}
      </div>
    );
  }

  if (match.quote_requested && match.enquiry_id !== null) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-sm font-medium text-brand-700">
          <CircleCheck aria-hidden className="h-4 w-4" /> Quote requested
        </span>
        <Link href={`/deals/${match.enquiry_id}`} className={btn.primary}>
          Open deal room
        </Link>
      </div>
    );
  }

  const request = async () => {
    setBusy(true);
    setError(null);
    try {
      const enquiry = await api<{ id: number }>("/enquiries", { body: { listing_id: match.listing_id, requirement_id: requirementId } });
      onRequested(match.listing_id, enquiry.id);
      toast(`Quote requested from ${match.company_name}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <button onClick={request} disabled={busy} className={btn.primary}>
        {busy ? "Requesting…" : "Request quote"}
      </button>
      {error && (
        <p className="mt-1 text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Material vs freight share of the delivered cost per tonne. Freight is an assumption. */
export function CostBar({ m }: { m: Match }) {
  const freight = Number(m.cost.freight_per_tonne);
  const price = m.cost.price_per_tonne === null ? null : Number(m.cost.price_per_tonne);
  const total = (price ?? 0) + freight;
  const materialPct = price === null || total === 0 ? 0 : Math.round((price / total) * 100);
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={price === null ? `Freight ${rupees(m.cost.freight_per_tonne)} per tonne; material price not provided` : `Material ${materialPct}%, freight ${100 - materialPct}% of delivered cost`}>
        {price !== null && <span className="bg-brand-600" style={{ width: `${materialPct}%` }} />}
        <span className={price === null ? "w-full bg-accent-400/60" : "bg-accent-400"} style={price === null ? undefined : { width: `${100 - materialPct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-brand-600" /> Material {m.cost.price_per_tonne === null ? "— price on request" : rupees(m.cost.price_per_tonne)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-accent-400" /> Freight {rupees(m.cost.freight_per_tonne)} (Assumption)
        </span>
      </div>
    </div>
  );
}

interface CardProps {
  match: Match;
  rank: number;
  active: boolean;
  selected: boolean;
  selectDisabled: boolean;
  requirementId: number;
  onSelect: () => void;
  onOpen: () => void;
  onRequested: OnRequested;
  bestPick?: boolean;
}

/** Discovery card: colour banner with score ring, chips, big delivered ₹/t and km. "Details" opens the side drawer. */
export const MatchCard = forwardRef<HTMLElement, CardProps>(function MatchCard(
  { match: m, rank, active, selected, selectDisabled, requirementId, onSelect, onOpen, onRequested, bestPick = false },
  ref,
) {
  return (
    <article
      ref={ref}
      className={`flex flex-col overflow-hidden rounded-card border bg-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift ${
        active ? "border-brand-600 ring-2 ring-brand-600" : "border-slate-200"
      }`}
    >
      <MaterialBanner category={m.material_category} hazardous={m.is_hazardous}>
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold text-slate-800">#{rank}</span>
      </MaterialBanner>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900">
              <Link href={`/profile/${m.company_id}`} className="hover:underline">
                {m.company_name}
              </Link>
            </h3>
            <p className="mt-0.5 text-sm text-slate-600">
              {m.material_name} · {m.city ?? "City not provided"}
            </p>
          </div>
          <ScoreRing score={m.score} />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <MaterialChip category={m.material_category} />
          <CompanyBadge claimed={m.company_claimed} />
          {m.is_hazardous && <HazardBadge />}
          {m.no_lab_report && <NoLabReportBadge />}
          {bestPick && (
            <Chip tone="accent" icon={Sparkles}>
              AI suggested pick
            </Chip>
          )}
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900">
              {m.cost.delivered_per_tonne === null ? "Price on request" : rupees(m.cost.delivered_per_tonne)}
            </p>
            <p className="text-xs text-slate-500">Delivered cost / tonne</p>
          </div>
          <div className="text-right">
            <p className="inline-flex items-center gap-1 text-sm font-medium text-slate-900">
              <Route aria-hidden className="h-4 w-4 text-slate-500" />
              {km(m.route.road_km)}
            </p>
            <p className="text-xs text-slate-500">{m.route.estimated ? "Estimated road km" : "By road"}</p>
          </div>
        </div>

        <div className="mt-3">
          <ReasonList reasons={topReasons(m.reasons)} />
        </div>
        {m.cost.saving && (
          <p className={`mt-2 text-sm font-medium ${Number(m.cost.saving.per_month) >= 0 ? "text-brand-700" : "text-slate-800"}`}>
            Raw material / month: {savingText(m.cost.saving.per_month)}
          </p>
        )}

        <div className="mt-auto space-y-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`flex items-center gap-2 text-sm ${selectDisabled ? "text-slate-500" : "text-slate-700"}`}>
              <input type="checkbox" checked={selected} disabled={selectDisabled} onChange={onSelect} className="h-4 w-4 accent-brand-600" />
              Compare
            </label>
            <button type="button" onClick={onOpen} className={btn.ghost} aria-haspopup="dialog">
              Details and reasons
            </button>
          </div>
          <QuoteAction match={m} requirementId={requirementId} onRequested={onRequested} />
        </div>
      </div>
    </article>
  );
});

/** Everything about one match, shown in the side drawer. */
export function MatchDetail({ match: m, requirementId, onRequested }: { match: Match; requirementId: number; onRequested: OnRequested }) {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600">
            {m.material_name} · {m.city ?? "City not provided"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <MaterialChip category={m.material_category} />
            <CompanyBadge claimed={m.company_claimed} />
            {m.is_hazardous && <HazardBadge />}
            {m.no_lab_report && <NoLabReportBadge />}
          </div>
        </div>
        <ScoreRing score={m.score} size={64} />
      </div>
      <p className="rounded-xl bg-accent-50 p-3 text-sm text-accent-800">Potential match — companies must verify technical suitability.</p>

      <section className="rounded-card border border-slate-200 bg-white p-4">
        <h3 className="font-semibold text-slate-900">Why this match</h3>
        <div className="mt-3">
          <ReasonList reasons={m.reasons} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Points: material {m.breakdown.material}/35 · quantity {m.breakdown.quantity}/20 · spec {m.breakdown.spec}/25 · distance {m.breakdown.distance}/10 · trust{" "}
          {m.breakdown.trust}/10
        </p>
      </section>

      <section className="rounded-card border border-slate-200 bg-white p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold text-slate-900">Delivered cost / tonne</h3>
          <p className="text-lg font-semibold text-slate-900">{deliveredText(m)}</p>
        </div>
        <div className="mt-3">
          <CostBar m={m} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-slate-500">Monthly cost for your need</dt>
            <dd className="text-slate-900">{m.cost.monthly_cost === null ? "Price on request" : rupees(m.cost.monthly_cost)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Road distance</dt>
            <dd className="text-slate-900">{roadText(m)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Travel time</dt>
            <dd className="text-slate-900">{hours(m.route.duration_hours)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Available</dt>
            <dd className="text-slate-900">{tonnesPerMonth(m.quantity_tonnes_per_month)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Spec fit</dt>
            <dd className="text-slate-900">{specFitText(m)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Trust score</dt>
            <dd className="text-slate-900">{trustText(m.trust_score)}</dd>
          </div>
          {m.cost.saving && (
            <div className="col-span-2">
              <dt className="text-slate-500">Raw material / month</dt>
              <dd className={`font-medium ${Number(m.cost.saving.per_month) >= 0 ? "text-brand-700" : "text-slate-900"}`}>{savingText(m.cost.saving.per_month)}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="rounded-card border border-slate-200 bg-white p-4 text-sm">
        <h3 className="font-semibold text-slate-900">Sources</h3>
        <ul className="mt-2 space-y-1.5">
          <li>{m.source || !m.company_claimed ? <SourceLink source={m.source} /> : <span className="text-xs text-slate-600">Source: listed by the supplier</span>}</li>
          <li>
            <Link href={`/profile/${m.company_id}`} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
              Company profile <ExternalLink aria-hidden className="h-3 w-3" />
            </Link>
          </li>
          <li className="text-xs text-slate-600">Road distance and travel time from OpenStreetMap routing (OSRM).</li>
        </ul>
      </section>

      <QuoteAction match={m} requirementId={requirementId} onRequested={onRequested} />
    </div>
  );
}

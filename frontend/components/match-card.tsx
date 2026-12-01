"use client";

import Link from "next/link";
import { forwardRef, useState } from "react";
import { HazardBadge, NoLabReportBadge } from "@/components/badges";
import { savingText } from "@/components/savings";
import { SourceLink } from "@/components/source-link";
import { api } from "@/lib/api";
import { hours, km, rupees, tonnesPerMonth, trustText } from "@/lib/format";
import type { Match, MatchReason } from "@/lib/types";

export function CompanyBadge({ claimed }: { claimed: boolean }) {
  return claimed ? (
    <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">On SymbioMatch</span>
  ) : (
    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Public data — Unclaimed</span>
  );
}

const REASON_STYLE: Record<MatchReason["kind"], { mark: string; style: string }> = {
  good: { mark: "✓", style: "text-gray-700" },
  verify: { mark: "?", style: "text-gray-700" },
  warning: { mark: "!", style: "text-amber-800" },
};

export function ReasonList({ reasons }: { reasons: MatchReason[] }) {
  return (
    <ul className="space-y-0.5 text-sm">
      {reasons.map((r) => (
        <li key={r.text} className={`flex gap-2 ${REASON_STYLE[r.kind].style}`}>
          <span aria-hidden className="w-3 shrink-0 font-semibold">
            {REASON_STYLE[r.kind].mark}
          </span>
          {r.text}
        </li>
      ))}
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
          <button disabled className="cursor-not-allowed rounded-md bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-500" title="This company hasn't joined SymbioMatch yet">
            Request quote
          </button>
          <button onClick={invite} className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
            Invite this company
          </button>
        </div>
        {message && <p className="mt-1 break-all text-xs text-gray-600">{message}</p>}
      </div>
    );
  }

  if (match.quote_requested && match.enquiry_id !== null) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-emerald-700">✓ Quote requested</span>
        <Link href={`/deals/${match.enquiry_id}`} className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">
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
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <button onClick={request} disabled={busy} className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
        {busy ? "Requesting…" : "Request quote"}
      </button>
      {error && (
        <p className="mt-1 text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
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
  onFocus: () => void;
  onRequested: OnRequested;
  bestPick?: boolean;
}

export const MatchCard = forwardRef<HTMLElement, CardProps>(function MatchCard(
  { match: m, rank, active, selected, selectDisabled, requirementId, onSelect, onFocus, onRequested, bestPick = false },
  ref,
) {
  return (
    <article
      ref={ref}
      onClick={onFocus}
      className={`rounded-lg border p-4 transition-colors ${active ? "border-emerald-600 bg-emerald-50/40" : "border-gray-200"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xs font-semibold text-white">{rank}</span>
            <h3 className="font-semibold text-gray-900">
              <Link href={`/profile/${m.company_id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                {m.company_name}
              </Link>
            </h3>
            <CompanyBadge claimed={m.company_claimed} />
            {m.is_hazardous && <HazardBadge />}
            {m.no_lab_report && <NoLabReportBadge />}
            {bestPick && <span className="rounded bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">AI suggested pick</span>}
          </div>
          <p className="mt-0.5 text-sm text-gray-600">
            {m.material_name} · {m.city ?? "City not provided"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold text-gray-900">{m.score}</p>
          <p className="text-xs text-gray-500">match score / 100</p>
        </div>
      </div>

      <div className="mt-3">
        <ReasonList reasons={topReasons(m.reasons)} />
        <details className="mt-1 text-sm" onClick={(e) => e.stopPropagation()}>
          <summary className="cursor-pointer text-xs text-emerald-700 underline">All reasons and points</summary>
          <div className="mt-2 space-y-2">
            <ReasonList reasons={m.reasons} />
            <p className="text-xs text-gray-500">
              Points: material {m.breakdown.material}/35 · quantity {m.breakdown.quantity}/20 · spec {m.breakdown.spec}/25 · distance{" "}
              {m.breakdown.distance}/10 · trust {m.breakdown.trust}/10
            </p>
          </div>
        </details>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-gray-500">Delivered cost / tonne</dt>
          <dd className="font-medium text-gray-900">{deliveredText(m)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Road distance</dt>
          <dd className="text-gray-900">{roadText(m)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Travel time</dt>
          <dd className="text-gray-900">{hours(m.route.duration_hours)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Available</dt>
          <dd className="text-gray-900">{tonnesPerMonth(m.quantity_tonnes_per_month)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Material price / tonne</dt>
          <dd className="text-gray-900">{m.cost.price_per_tonne === null ? "Price on request" : rupees(m.cost.price_per_tonne)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Freight / tonne</dt>
          <dd className="text-gray-900">{rupees(m.cost.freight_per_tonne)}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Trust score</dt>
          <dd className="text-gray-900">{trustText(m.trust_score)}</dd>
        </div>
        {m.cost.saving && (
          <div>
            <dt className="text-gray-500">Raw material / month</dt>
            <dd className={`font-medium ${Number(m.cost.saving.per_month) >= 0 ? "text-emerald-700" : "text-gray-900"}`}>{savingText(m.cost.saving.per_month)}</dd>
          </div>
        )}
      </dl>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-4">
          <label className={`flex items-center gap-2 text-sm ${selectDisabled ? "text-gray-400" : "text-gray-700"}`}>
            <input type="checkbox" checked={selected} disabled={selectDisabled} onChange={onSelect} className="h-4 w-4 accent-emerald-600" />
            Compare
          </label>
          {m.source || !m.company_claimed ? <SourceLink source={m.source} /> : <span className="text-xs text-gray-500">Source: listed by the supplier</span>}
        </div>
        <QuoteAction match={m} requirementId={requirementId} onRequested={onRequested} />
      </div>
    </article>
  );
});

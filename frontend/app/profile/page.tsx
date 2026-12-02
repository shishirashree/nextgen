"use client";

import Link from "next/link";
import { useEffect } from "react";
import { HazardBadge } from "@/components/badges";
import { ClaimButton } from "@/components/claim-button";
import { SourceLink } from "@/components/source-link";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { trustText } from "@/lib/format";
import type { PublicListing, PublicProfile } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function UnclaimedBadge() {
  return <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Public data — Unclaimed</span>;
}

function quantity(l: PublicListing): string {
  if (l.quantity_tonnes_per_month === null) return "Not provided";
  return `${Number(l.quantity_tonnes_per_month).toLocaleString("en-IN", { maximumFractionDigits: 1 })} t/month (annual figure ÷ 12)`;
}

function ProfileCard({ profile }: { profile: PublicProfile }) {
  const { company, facilities, listings } = profile;
  return (
    <article id={`company-${company.id}`} className="scroll-mt-6 rounded-card border border-slate-200 p-5 target:border-brand-600 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">{company.name}</h2>
            <UnclaimedBadge />
          </div>
          <p className="text-sm text-slate-600">
            {company.industry ?? "Industry: Not provided"} · {company.city ?? "City: Not provided"} · Trust score: {trustText(company.trust_score)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <ClaimButton companyId={company.id} returnTo={`/profile/${company.id}`} />
          <Link href={`/profile/${company.id}`} className="text-sm text-brand-700 underline">
            Full profile
          </Link>
        </div>
      </div>

      {facilities.map((f) => (
        <p key={f.id} className="mt-2 text-sm text-slate-500">
          {f.name}: {f.address ?? "Address not provided"}
        </p>
      ))}

      <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
        {listings.map((l) => (
          <li key={l.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900">{l.material_name}</span>
              <span className="text-slate-500">({l.material_category})</span>
              {l.is_hazardous && <HazardBadge />}
            </div>
            <p className="text-slate-600">Quantity: {quantity(l)}</p>
            <p className="text-slate-600">Composition: {l.composition?.notes ?? "Not provided"}</p>
            <p className="text-slate-600">Price: Not provided</p>
            <SourceLink source={l.source} />
          </li>
        ))}
        {listings.length === 0 && <li className="py-3 text-sm text-slate-500">No by-products recorded in public data.</li>}
      </ul>
    </article>
  );
}

export default function PublicProfilesPage() {
  const { data, error, loading, reload } = useApi<PublicProfile[]>("/profiles");

  // An invite link (/profile#company-12) points at one company; scroll to it once the list has loaded.
  useEffect(() => {
    if (data && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [data]);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/" className="text-sm font-semibold text-brand-700">
        SymbioMatch
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Public company profiles</h1>
      <p className="mt-1 text-sm text-slate-600">
        Built only from public records, such as BRSR filings. These companies have not joined SymbioMatch, so nothing here is an active
        listing. If this is your company, claim the profile to review and publish it.
      </p>

      <div className="mt-6 space-y-4">
        {loading && <Loading label="Loading public profiles…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && data.length === 0 && (
          <Empty title="No public profiles yet">Profiles appear here after the team imports data/public_profiles.csv.</Empty>
        )}
        {data?.map((p) => <ProfileCard key={p.company.id} profile={p} />)}
      </div>
    </div>
  );
}

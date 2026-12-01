"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HazardBadge } from "@/components/badges";
import { SourceLink } from "@/components/source-link";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { api } from "@/lib/api";
import { trustText } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import type { PublicListing, PublicProfile } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function UnclaimedBadge() {
  return <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Public data — Unclaimed</span>;
}

function quantity(l: PublicListing): string {
  if (l.quantity_tonnes_per_month === null) return "Not provided";
  return `${Number(l.quantity_tonnes_per_month).toLocaleString("en-IN", { maximumFractionDigits: 1 })} t/month (annual figure ÷ 12)`;
}

function ClaimButton({ companyId }: { companyId: number }) {
  const { me, refresh } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const style = "rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-60";

  if (!me) {
    return (
      <Link href="/login?next=/profile" className={style}>
        Claim this profile
      </Link>
    );
  }
  if (me.user.role !== "supplier") {
    return <p className="text-xs text-gray-500">Only supplier accounts can claim a company profile.</p>;
  }

  const claim = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/profiles/${companyId}/claim`, { method: "POST" });
      await refresh();
      router.push("/supplier");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="text-right">
      <button onClick={claim} disabled={busy} className={style}>
        {busy ? "Claiming…" : "Claim this profile"}
      </button>
      {error && (
        <p className="mt-1 max-w-xs text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ProfileCard({ profile }: { profile: PublicProfile }) {
  const { company, facilities, listings } = profile;
  return (
    <article id={`company-${company.id}`} className="scroll-mt-6 rounded-lg border border-gray-200 p-5 target:border-emerald-600">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900">{company.name}</h2>
            <UnclaimedBadge />
          </div>
          <p className="text-sm text-gray-600">
            {company.industry ?? "Industry: Not provided"} · {company.city ?? "City: Not provided"} · Trust score: {trustText(company.trust_score)}
          </p>
        </div>
        <ClaimButton companyId={company.id} />
      </div>

      {facilities.map((f) => (
        <p key={f.id} className="mt-2 text-sm text-gray-500">
          {f.name}: {f.address ?? "Address not provided"}
        </p>
      ))}

      <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100">
        {listings.map((l) => (
          <li key={l.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-gray-900">{l.material_name}</span>
              <span className="text-gray-500">({l.material_category})</span>
              {l.is_hazardous && <HazardBadge />}
            </div>
            <p className="text-gray-600">Quantity: {quantity(l)}</p>
            <p className="text-gray-600">Composition: {l.composition?.notes ?? "Not provided"}</p>
            <p className="text-gray-600">Price: Not provided</p>
            <SourceLink source={l.source} />
          </li>
        ))}
        {listings.length === 0 && <li className="py-3 text-sm text-gray-500">No by-products recorded in public data.</li>}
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
    <main className="mx-auto max-w-4xl px-6 py-10">
      <Link href="/" className="text-sm font-semibold text-emerald-700">
        SymbioMatch
      </Link>
      <h1 className="mt-4 text-2xl font-semibold text-gray-900">Public company profiles</h1>
      <p className="mt-1 text-sm text-gray-600">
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
    </main>
  );
}

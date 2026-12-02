"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CompanyBadge, HazardBadge, StatusBadge } from "@/components/badges";
import { ClaimButton } from "@/components/claim-button";
import { SourceLink } from "@/components/source-link";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { useAuth } from "@/lib/auth";
import { dateOnly, NOT_PROVIDED, rupeesPerTonne, tonnesPerMonth, trustText } from "@/lib/format";
import type { CompanyProfile } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function average(v: number | null): string {
  return v === null ? NOT_PROVIDED : `${v.toFixed(1)} / 5`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

function Listings({ p }: { p: CompanyProfile }) {
  const claimed = p.company.claimed;
  if (p.listings.length === 0) {
    return <p className="text-sm text-slate-500">{claimed ? "No active listings right now." : "No by-products recorded in public data."}</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-card border border-slate-200 bg-white">
      {p.listings.map((l) => (
        <li key={l.id} className="p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-900">{l.title}</span>
            <span className="text-slate-500">
              {l.material_name !== l.title ? `${l.material_name} · ` : ""}
              {l.material_category}
            </span>
            <StatusBadge status={l.status} />
            {l.is_hazardous && <HazardBadge />}
          </div>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-3">
            <Fact label="Quantity">
              {tonnesPerMonth(l.quantity_tonnes_per_month)}
              {!claimed && l.quantity_tonnes_per_month !== null && <span className="text-slate-500"> (annual figure ÷ 12)</span>}
            </Fact>
            <Fact label="Price">{l.price_per_tonne === null ? (claimed ? "Price on request" : NOT_PROVIDED) : rupeesPerTonne(l.price_per_tonne)}</Fact>
            <Fact label="Composition notes">{l.composition_notes ?? NOT_PROVIDED}</Fact>
          </dl>
          <div className="mt-2">
            {l.source || !claimed ? <SourceLink source={l.source} /> : <span className="text-xs text-slate-500">Source: listed by the company</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ratings({ p }: { p: CompanyProfile }) {
  const s = p.rating_summary;
  if (s.count === 0) return <p className="text-sm text-slate-500">No ratings yet. Ratings come from companies after a deal is delivered.</p>;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <Fact label="Ratings">{s.count}</Fact>
        <Fact label="Quality">{average(s.quality)}</Fact>
        <Fact label="Timeliness">{average(s.timeliness)}</Fact>
        <Fact label="Communication">{average(s.communication)}</Fact>
      </dl>
      <ul className="divide-y divide-slate-100 rounded-card border border-slate-200 bg-white">
        {p.ratings.map((r, i) => (
          <li key={i} className="p-3 text-sm">
            <p className="text-slate-700">
              Quality {r.quality} · Timeliness {r.timeliness} · Communication {r.communication}
              <span className="ml-2 text-xs text-slate-500">{dateOnly(r.created_at)}</span>
            </p>
            {r.comment && <p className="mt-1 text-slate-900">“{r.comment}”</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CompanyProfilePage() {
  const { companyId } = useParams<{ companyId: string }>();
  const { me, loading: checkingLogin } = useAuth();
  // Profiles need a login, so a visitor gets the prompt below without a failing request.
  const { data: p, error, loading, reload } = useApi<CompanyProfile>(me ? `/companies/${companyId}` : null);
  const back = me?.user.role === "supplier" ? "/supplier" : me?.user.role === "buyer" ? "/buyer" : "/profile";
  const own = me?.company?.id === Number(companyId);

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={back} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back
      </Link>

      {(checkingLogin || (loading && !p)) && <Loading label="Loading company profile…" />}
      {!checkingLogin && !me && (
        <div className="mt-6">
          <Empty title="Log in to see company profiles" action={{ href: `/login?next=/profile/${companyId}`, label: "Log in" }}>
            Profiles show listings, sources and ratings to signed-in buyers and suppliers.
          </Empty>
        </div>
      )}
      {error && me && (
        <div className="mt-6">
          <ErrorMessage message={error} onRetry={reload} />
        </div>
      )}

      {p && (
        <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{p.company.name}</h1>
                <CompanyBadge claimed={p.company.claimed} />
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {p.company.claimed
                  ? "This company has an account on SymbioMatch. Details below are as entered by the company."
                  : "Built only from public records. This company has not joined SymbioMatch, so nothing here is an active listing."}
              </p>
            </div>
            {!p.company.claimed && <ClaimButton companyId={p.company.id} returnTo={`/profile/${p.company.id}`} />}
            {own && (
              <Link href={back} className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                Go to your dashboard
              </Link>
            )}
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 rounded-card border border-slate-200 p-4 text-sm sm:grid-cols-3 bg-white">
            <Fact label="Industry">{p.company.industry ?? NOT_PROVIDED}</Fact>
            <Fact label="City">{p.company.city ?? NOT_PROVIDED}</Fact>
            <Fact label="Trust score">{trustText(p.company.trust_score)}</Fact>
            <Fact label="SPCB-authorised receiver">{p.company.spcb_authorised ? "Yes (as recorded on the platform)" : "Not marked"}</Fact>
            {p.open_requirements > 0 && <Fact label="Open material requirements">{p.open_requirements}</Fact>}
          </dl>

          <section className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">Facilities</h2>
            {p.facilities.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No facilities recorded.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm text-slate-700">
                {p.facilities.map((f) => (
                  <li key={f.id}>
                    {f.name} · {f.city ?? "City not provided"}
                    {!p.company.claimed && <span className="text-slate-500"> · {f.address ?? "Address not provided"}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">{p.company.claimed ? "Active listings" : "By-products in public records"}</h2>
            <div className="mt-2">
              <Listings p={p} />
            </div>
          </section>

          {p.sources.length > 0 && (
            <section className="mt-6">
              <h2 className="text-lg font-semibold text-slate-900">Sources</h2>
              <ul className="mt-2 space-y-1">
                {p.sources.map((s) => (
                  <li key={s.id}>
                    <SourceLink source={s} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-6">
            <h2 className="text-lg font-semibold text-slate-900">Ratings received</h2>
            <div className="mt-2">
              <Ratings p={p} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

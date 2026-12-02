"use client";

import { ArrowRight, ClipboardList, Factory, Handshake, Recycle, Sparkles, Upload, Wheat } from "lucide-react";
import Link from "next/link";
import { CallbackButton } from "@/components/callback-button";
import { Skeleton } from "@/components/ui";
import { homeFor, useAuth } from "@/lib/auth";
import type { PublicStats } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const STEPS = [
  { icon: Upload, title: "List or post", text: "Suppliers list a by-product (an SDS fills the form for you). Buyers post the material they need." },
  { icon: Sparkles, title: "See potential matches", text: "Ranked by fit, with the reasons, road distance and delivered cost per tonne." },
  { icon: Handshake, title: "Agree in the deal room", text: "Chat, share test reports, quote, call and agree terms. Contacts are shared once a quote is accepted." },
];

function LiveCounts() {
  const { data, error, loading } = useApi<PublicStats>("/stats");
  const items: { label: string; value: (d: PublicStats) => string }[] = [
    { label: "Active by-product listings", value: (d) => d.active_listings.toLocaleString("en-IN") },
    { label: "Open buyer needs", value: (d) => d.open_requirements.toLocaleString("en-IN") },
    { label: "Companies on SymbioMatch", value: (d) => d.companies_joined.toLocaleString("en-IN") },
    { label: "Tonnes delivered", value: (d) => Number(d.tonnes_delivered).toLocaleString("en-IN", { maximumFractionDigits: 1 }) },
  ];
  if (error) return null; // counts are a nice-to-have; the page works without them
  return (
    <section aria-labelledby="live" className="mx-auto max-w-6xl px-4 md:px-8">
      <h2 id="live" className="sr-only">
        Live counts
      </h2>
      <dl className="grid grid-cols-2 gap-4 rounded-card border border-line bg-white p-6 shadow-soft md:grid-cols-4">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="text-sm text-slate-600">{i.label}</dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">{loading || !data ? <Skeleton className="h-9 w-16" /> : i.value(data)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-slate-600">Live from the platform database. Public profiles that nobody has claimed are not counted as listings.</p>
    </section>
  );
}

export default function Home() {
  const { me } = useAuth();
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 md:px-8">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white">
            <Recycle aria-hidden className="h-5 w-5" />
          </span>
          SymbioMatch
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2">
          {me ? (
            <Link href={homeFor(me.user.role)} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
              My dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Log in
              </Link>
              <Link href="/signup" className="rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <div className="bg-circular-wash">
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 md:px-8 md:pt-16">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-sm font-medium text-brand-800 ring-1 ring-inset ring-brand-200">
            Mysuru · Bengaluru
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-slate-900 md:text-6xl">
            One factory&apos;s waste. <span className="text-brand-700">Another factory&apos;s raw material.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-600">
            List what your plant generates, post what you need, and see potential matches with road distance and delivered cost per tonne.
          </p>

          {me ? (
            <Link href={homeFor(me.user.role)} className="mt-8 inline-flex items-center gap-2 rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">
              Go to my dashboard <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          ) : (
            <div className="mt-8 grid max-w-3xl gap-4 sm:grid-cols-2">
              <Link href="/signup?role=supplier" className="group rounded-card border border-line bg-white p-5 shadow-soft card-lift hover:border-brand-700 hover:shadow-lift">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Factory aria-hidden className="h-5 w-5" />
                </span>
                <span className="mt-3 flex items-center gap-1 text-lg font-semibold text-slate-900">
                  I have a by-product <ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1 block text-sm text-slate-600">Supplier: sell or give away what your plant generates.</span>
              </Link>
              <Link href="/signup?role=buyer" className="group rounded-card border border-line bg-white p-5 shadow-soft card-lift hover:border-brand-700 hover:shadow-lift">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-50 text-accent-700">
                  <ClipboardList aria-hidden className="h-5 w-5" />
                </span>
                <span className="mt-3 flex items-center gap-1 text-lg font-semibold text-slate-900">
                  I need raw material <ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1 block text-sm text-slate-600">Buyer: use a by-product in place of virgin material.</span>
              </Link>
              <Link href="/signup?role=small" className="card-lift flex items-center gap-3 rounded-card border border-dashed border-slate-300 bg-white/80 p-4 text-sm hover:border-brand-700 sm:col-span-2">
                <Wheat aria-hidden className="h-5 w-5 shrink-0 text-biomass-700" />
                <span>
                  <span className="font-semibold text-slate-900">Small producer or farmer group?</span>{" "}
                  <span className="text-slate-600">Rice husk, coconut husk and other crop residue. Simple form in English, ಕನ್ನಡ or हिन्दी.</span>
                </span>
              </Link>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            <Link href="/profile" className="font-medium text-brand-700 hover:underline">
              Browse public company profiles
            </Link>
            <span>
              Prefer to talk? <CallbackButton />
            </span>
          </div>
        </section>
        </div>

        <div className="-mt-6">
          <LiveCounts />
        </div>

        <section aria-labelledby="how" className="mx-auto max-w-6xl px-4 py-16 md:px-8">
          <h2 id="how" className="text-2xl font-semibold tracking-tight text-slate-900">
            How it works
          </h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card-lift rounded-card border border-line bg-white p-6 shadow-soft">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white">
                    <s.icon aria-hidden className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-slate-600">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-600 md:px-8">
          Matches are suggestions only. Companies must verify technical suitability. Map data © OpenStreetMap contributors.
        </p>
      </footer>
    </div>
  );
}

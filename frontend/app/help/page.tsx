"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CallbackButton } from "@/components/callback-button";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { CATEGORY_LABELS, SupportForm, TicketStatusBadge } from "@/components/support-form";
import { PageHeader, field } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import type { FaqItem, Ticket } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function matches(item: FaqItem, words: string[]): boolean {
  const text = `${item.topic} ${item.question} ${item.answer}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

function Faq() {
  const { data, error, loading, reload } = useApi<FaqItem[]>("/help/faq");
  const [query, setQuery] = useState(useSearchParams().get("q") ?? "");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (data ?? []).filter((item) => matches(item, words));

  return (
    <section aria-labelledby="faq-title">
      <h2 id="faq-title" className="text-lg font-semibold text-slate-900">
        Frequently asked questions
      </h2>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search help, e.g. delivered cost, hazardous, claim"
        aria-label="Search help"
        className={field}
      />
      <div className="mt-4">
        {loading && <Loading label="Loading help…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && shown.length === 0 && (
          <Empty title="No answers match your search">
            Try other words, or{" "}
            <a href="#contact" className="font-medium text-brand-700 underline">
              contact support
            </a>
            .
          </Empty>
        )}
        {shown.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-card border border-slate-200 bg-white shadow-soft">
            {shown.map((item) => (
              <details key={item.id} id={`faq-${item.id}`} className="group p-4" open={words.length > 0 && shown.length <= 3}>
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-sm font-medium text-slate-900">
                  <span>
                    {item.question}
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-600">{item.topic}</span>
                  </span>
                  <span className="text-slate-500 group-open:rotate-180" aria-hidden>
                    ▾
                  </span>
                </summary>
                <p className="mt-2 text-sm leading-6 text-slate-700">{item.answer}</p>
                {item.links.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.links.map((l) => (
                      <Link key={l.href} href={l.href} className="rounded-full border border-brand-600 px-3 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50">
                        {l.label}
                      </Link>
                    ))}
                  </div>
                )}
              </details>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Support() {
  const { data, error, loading, reload } = useApi<Ticket[]>("/support/tickets");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  useEffect(() => setTickets(data ?? []), [data]);

  useEffect(() => {
    if (window.location.hash === "#contact") document.getElementById("contact")?.scrollIntoView();
  }, []);

  return (
    <section id="contact" aria-labelledby="contact-title" className="scroll-mt-6">
      <h2 id="contact-title" className="text-lg font-semibold text-slate-900">
        Contact support
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Can&apos;t find the answer? Send us a ticket and follow its status here, or <CallbackButton /> to talk on the phone.
      </p>
      <div className="mt-4 rounded-card border border-slate-200 bg-white p-4 shadow-soft">
        <SupportForm onCreated={(t) => setTickets([t, ...tickets])} />
      </div>

      <h3 className="mt-6 text-sm font-semibold text-slate-900">Your tickets</h3>
      <div className="mt-2">
        {loading && <Loading label="Loading your tickets…" />}
        {error && <ErrorMessage message={error} onRetry={reload} />}
        {data && tickets.length === 0 && <p className="text-sm text-slate-500">You have not raised any tickets.</p>}
        <ul className="space-y-2">
          {tickets.map((t) => (
            <li key={t.id} className="rounded-card border border-slate-200 p-3 text-sm bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">
                  #{t.id} {t.subject}
                </span>
                <TicketStatusBadge status={t.status} />
              </div>
              <p className="mt-1 text-slate-500">
                {CATEGORY_LABELS[t.category]} · {dateTime(t.created_at)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function HelpPage() {
  const { me } = useAuth();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Help centre"
        subtitle={`Answers for ${me?.user.role === "buyer" ? "buyers" : "suppliers"}. You can also ask SymbioGuide, the chat button at the bottom right.`}
      />
      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        <Suspense fallback={<Loading label="Loading help…" />}>
          <Faq />
        </Suspense>
        <Support />
      </div>
    </div>
  );
}

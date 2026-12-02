"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui";

export interface Tab {
  id: string;
  label: string;
  count?: number;
  content: React.ReactNode;
}

/** Page title plus pill tabs (?tab=…). The app shell around it gives the sidebar and top bar. */
export function DashboardShell({ title, subtitle, actions, tabs }: { title: string; subtitle?: string; actions?: React.ReactNode; tabs: Tab[] }) {
  const params = useSearchParams();
  const active = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];

  return (
    <>
      <div className="bg-circular-wash -mx-4 rounded-none px-4 pb-4 pt-5 sm:mx-0 sm:rounded-card sm:px-6">
        <PageHeader title={title} subtitle={subtitle} actions={actions} />
        <nav aria-label="Dashboard sections" className="-mx-1 -mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
        {tabs.map((t) => {
          const here = t.id === active.id;
          return (
            <Link
              key={t.id}
              href={`?tab=${t.id}`}
              aria-current={here ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                here ? "border-brand-700 bg-brand-700 text-white shadow-sm" : "border-line bg-white text-slate-700 hover:border-brand-200 hover:text-slate-900"
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className={`rounded-full px-2 py-0.5 text-xs ${here ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"}`}>{t.count}</span>
              )}
            </Link>
          );
        })}
        </nav>
      </div>
      <section className="pt-6" aria-label={active.label}>
        {active.content}
      </section>
    </>
  );
}

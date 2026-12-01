"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertsBell } from "@/components/alerts-bell";
import { CallbackButton } from "@/components/callback-button";
import { useAuth } from "@/lib/auth";

export interface Tab {
  id: string;
  label: string;
  count?: number;
  content: React.ReactNode;
}

export function DashboardShell({ title, subtitle, tabs }: { title: string; subtitle?: string; tabs: Tab[] }) {
  const { me, logout } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const active = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-lg font-semibold text-gray-900">
            Symbio<span className="text-emerald-600">Match</span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-gray-600 sm:inline">{me?.company?.name} · {me?.user.email}</span>
            {me?.company && (
              <Link href={`/profile/${me.company.id}`} className="font-medium text-gray-700 hover:text-gray-900">
                Company profile
              </Link>
            )}
            <Link href="/map" className="font-medium text-gray-700 hover:text-gray-900">
              Symbiosis map
            </Link>
            <Link href="/help" className="font-medium text-gray-700 hover:text-gray-900">
              Help
            </Link>
            <span className="hidden lg:inline">
              <CallbackButton />
            </span>
            <AlertsBell />
            <button
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              className="rounded-md border border-gray-300 px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
        <nav className="mt-6 flex gap-1 overflow-x-auto border-b border-gray-200" role="tablist">
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={`?tab=${t.id}`}
              role="tab"
              aria-selected={t.id === active.id}
              className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
                t.id === active.id ? "border-emerald-600 text-emerald-700" : "border-transparent text-gray-600 hover:text-gray-900"
              }`}
            >
              {t.label}
              {t.count !== undefined && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{t.count}</span>}
            </Link>
          ))}
        </nav>
        <section className="py-6" role="tabpanel">
          {active.content}
        </section>
      </main>
    </div>
  );
}

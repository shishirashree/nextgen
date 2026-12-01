"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import {
  Bell,
  ClipboardCheck,
  Columns3,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  PackagePlus,
  Search,
  Send,
  Settings,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { cn, timeAgo } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Role } from "@/lib/types";
import { Logo } from "./logo";

export const NAV: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; roles: Role[] }[] = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, roles: ["buyer", "supplier", "reviewer"] },
  { href: "/app/discover", label: "Find Materials", icon: Search, roles: ["buyer", "reviewer"] },
  { href: "/app/listings", label: "List By-products", icon: PackagePlus, roles: ["supplier"] },
  { href: "/app/matches", label: "AI Matches", icon: Sparkles, roles: ["buyer"] },
  { href: "/app/map", label: "Explore Map", icon: Map, roles: ["buyer", "supplier", "reviewer"] },
  { href: "/app/compare", label: "Compare Suppliers", icon: Columns3, roles: ["buyer"] },
  { href: "/app/requests", label: "Connection Requests", icon: Send, roles: ["buyer", "supplier"] },
  { href: "/app/review", label: "Material Review", icon: ClipboardCheck, roles: ["reviewer"] },
  { href: "/app/settings", label: "Settings", icon: Settings, roles: ["buyer", "supplier", "reviewer"] },
];

const ROLE_LABEL: Record<Role, string> = { buyer: "Buyer", supplier: "Supplier", reviewer: "Technical Reviewer" };

function Sidebar({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV.filter((n) => n.roles.includes(role)).map((n) => {
        const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
            )}
          >
            <n.icon className={cn("size-[18px]", active ? "text-emerald" : "text-white/50 group-hover:text-white/80")} />
            {n.label}
            {active && <span className="ml-auto size-1.5 rounded-full bg-emerald" />}
          </Link>
        );
      })}
    </nav>
  );
}

function Notifications() {
  const { data } = useApi<{ id: string; text: string; href: string; at: string; status: string }[]>("/notifications");
  const count = data?.filter((d) => d.status === "pending" || d.status === "review_pending").length ?? 0;
  return (
    <DM.Root>
      <DM.Trigger className="relative grid size-10 place-items-center rounded-xl text-ink-muted transition hover:bg-mist" aria-label="Notifications">
        <Bell className="size-5" />
        {count > 0 && (
          <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-emerald px-1 text-[10px] font-bold text-white">
            {count}
          </span>
        )}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={8} className="z-50 w-80 rounded-2xl border border-line bg-white p-2 shadow-pop">
          <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">Notifications</p>
          {!data?.length && <p className="px-3 py-6 text-center text-sm text-ink-muted">You&apos;re all caught up.</p>}
          {data?.map((n) => (
            <DM.Item key={n.id} asChild>
              <Link href={n.href} className="block rounded-xl px-3 py-2.5 text-sm outline-none hover:bg-mist/60 focus:bg-mist/60">
                <p className="text-ink">{n.text}</p>
                <p className="mt-0.5 text-xs text-ink-muted">{timeAgo(n.at)}</p>
              </Link>
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, user, router, path]);

  if (loading || !user) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        <div className="flex flex-col items-center gap-3 text-sm text-ink-muted">
          <div className="size-8 animate-spin rounded-full border-2 border-emerald border-t-transparent" />
          Loading your workspace…
        </div>
      </div>
    );
  }

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    router.push(user.role === "supplier" ? `/app/map?q=${encodeURIComponent(q)}` : `/app/discover?tab=browse&q=${encodeURIComponent(q)}`);
  };

  const side = (
    <div className="flex h-full flex-col bg-forest px-4 py-5">
      <Link href="/app" className="mb-8 px-2">
        <Logo light />
      </Link>
      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-white/35">{ROLE_LABEL[user.role]} workspace</p>
      <Sidebar role={user.role} onNavigate={() => setOpen(false)} />
      <div className="mt-auto rounded-2xl bg-white/5 p-4 text-xs leading-relaxed text-white/60">
        <p className="mb-1 font-semibold text-white/85">Find the right industrial resource.</p>
        Discover nearby opportunities. Compare the true estimated sourcing cost.
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-forest/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 animate-fade-up">
            {side}
            <button className="absolute right-3 top-5 rounded-lg p-1.5 text-white/70" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="size-5" />
            </button>
          </div>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line/70 bg-paper/85 px-4 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 text-ink lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <form onSubmit={search} className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search materials, suppliers, locations…"
              className="h-10 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm placeholder:text-ink-muted/70 focus:border-emerald focus:outline-none focus:ring-4 focus:ring-emerald/10"
            />
          </form>
          <div className="ml-auto flex items-center gap-1">
            <Notifications />
            <DM.Root>
              <DM.Trigger className="flex items-center gap-2.5 rounded-xl py-1.5 pl-1.5 pr-2 transition hover:bg-mist">
                <span className="grid size-8 place-items-center rounded-lg bg-forest text-xs font-bold text-white">
                  {user.full_name
                    .split(" ")
                    .map((s) => s[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-sm font-semibold leading-tight">{user.full_name}</span>
                  <span className="block text-xs leading-tight text-ink-muted">{ROLE_LABEL[user.role]}</span>
                </span>
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="end" sideOffset={8} className="z-50 w-64 rounded-2xl border border-line bg-white p-2 shadow-pop">
                  <div className="px-3 py-2">
                    <p className="text-sm font-semibold">{user.organization}</p>
                    <p className="text-xs text-ink-muted">{user.email}</p>
                  </div>
                  <DM.Separator className="my-1 h-px bg-line" />
                  <DM.Item asChild>
                    <Link href="/app/settings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm outline-none hover:bg-mist/60 focus:bg-mist/60">
                      <UserRound className="size-4" /> Profile & settings
                    </Link>
                  </DM.Item>
                  <DM.Item
                    onSelect={logout}
                    className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm text-danger outline-none hover:bg-danger-50 focus:bg-danger-50"
                  >
                    <LogOut className="size-4" /> Sign out
                  </DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

export function RoleGate({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-card">
        <h2 className="text-lg font-semibold">This area isn&apos;t available for your role</h2>
        <p className="mt-2 text-sm text-ink-muted">
          You&apos;re signed in as a {ROLE_LABEL[user.role].toLowerCase()}. This page is for {roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(" or ")} accounts.
        </p>
        <Link href="/app" className="mt-5 inline-block text-sm font-semibold text-emerald-600 hover:underline">
          Back to overview
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

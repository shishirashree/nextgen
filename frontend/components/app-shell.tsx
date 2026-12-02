"use client";

import {
  Boxes,
  ClipboardList,
  Handshake,
  Headset,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Map as MapIcon,
  Recycle,
  Search,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AlertsBell } from "@/components/alerts-bell";
import { CallbackButton } from "@/components/callback-button";
import { useAuth } from "@/lib/auth";
import type { Me, Role } from "@/lib/types";

interface NavItem {
  label: string;
  short: string;
  href: string;
  icon: LucideIcon;
  /** Which dashboard tabs count as this item (for the highlight). */
  tabs?: string[];
  /** Other paths that belong to this item. */
  prefix?: string;
}

function navFor(role: Role): NavItem[] {
  if (role === "admin") {
    return [
      { label: "Support queue", short: "Support", href: "/admin/support", icon: Headset, prefix: "/admin" },
      { label: "Help centre", short: "Help", href: "/help", icon: LifeBuoy, prefix: "/help" },
    ];
  }
  const home = role === "buyer" ? "/buyer" : "/supplier";
  const own =
    role === "buyer"
      ? { label: "Requirements", short: "Needs", href: "/buyer?tab=requirements", icon: ClipboardList, tabs: ["requirements"], prefix: "/buyer/requirements/new" }
      : { label: "Listings", short: "Listings", href: "/supplier?tab=listings", icon: Boxes, tabs: ["listings"], prefix: "/supplier/listings" };
  const matches =
    role === "buyer"
      ? { label: "Matches", short: "Matches", href: "/buyer?tab=matches", icon: Sparkles, tabs: ["matches", "local"], prefix: "/buyer/requirements/" }
      : { label: "Matches", short: "Matches", href: "/supplier?tab=nearby", icon: Sparkles, tabs: ["nearby"] };
  return [
    { label: "Dashboard", short: "Home", href: home, icon: LayoutDashboard, tabs: ["overview", ""] },
    own,
    matches,
    { label: "Deals", short: "Deals", href: `${home}?tab=deals`, icon: Handshake, tabs: ["deals", "enquiries"], prefix: "/deals" },
    { label: "Symbiosis map", short: "Map", href: "/map", icon: MapIcon, prefix: "/map" },
    { label: "Help", short: "Help", href: "/help", icon: LifeBuoy, prefix: "/help" },
  ];
}

function isActive(item: NavItem, path: string, tab: string, items: NavItem[]): boolean {
  const base = item.href.split("?")[0];
  if (item.tabs && path === base) return item.tabs.includes(tab);
  if (!item.prefix || !path.startsWith(item.prefix)) return false;
  // The longest matching prefix wins (e.g. /buyer/requirements/new is "Requirements", /buyer/requirements/5 is "Matches").
  const longer = items.some((o) => o !== item && o.prefix && o.prefix.length > item.prefix!.length && path.startsWith(o.prefix));
  return !longer;
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white">
        <Recycle aria-hidden className="h-5 w-5" />
      </span>
      SymbioMatch
    </Link>
  );
}

function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab") ?? "";
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = isActive(item, path, tab, items);
        const Icon = item.icon;
        return (
          <li key={item.label}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                active ? "bg-brand-50 text-brand-800" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon aria-hidden className={`h-5 w-5 ${active ? "text-brand-700" : "text-slate-500"}`} />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function BottomNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab") ?? "";
  const shown = items.filter((i) => i.short !== "Help").slice(0, 5);
  return (
    <ul className="grid" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map((item) => {
        const active = isActive(item, path, tab, items);
        const Icon = item.icon;
        return (
          <li key={item.label}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-brand-700" : "text-slate-600"}`}
            >
              <Icon aria-hidden className="h-5 w-5" />
              {item.short}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function HelpSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className="relative w-full max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/help?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search help…"
        aria-label="Search help"
        className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:bg-white focus:outline-none"
      />
    </form>
  );
}

const ROLE_LABEL: Record<Role, string> = { supplier: "Supplier", buyer: "Buyer", admin: "Admin" };

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

function AccountMenu({ me }: { me: Me }) {
  const { logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const name = me.company?.name ?? me.user.email;

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-sm font-semibold text-white"
      >
        <span aria-hidden>{initials(name)}</span>
        <span className="sr-only">Account menu for {name}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
            <p className="truncate text-xs text-slate-600">{me.user.email}</p>
          </div>
          {me.company && (
            <Link role="menuitem" href={`/profile/${me.company.id}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              <UserRound aria-hidden className="h-4 w-4" /> Company profile
            </Link>
          )}
          <Link role="menuitem" href="/help" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
            <LifeBuoy aria-hidden className="h-4 w-4" /> Help centre
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
          >
            <LogOut aria-hidden className="h-4 w-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

/** Signed-in workspace: sidebar on desktop, bottom nav on mobile, top bar with search, alerts, role and account. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();

  if (!me) {
    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-8">
            <Brand />
            <div className="flex items-center gap-2">
              <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Log in
              </Link>
              <Link href="/signup" className="rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
                Sign up
              </Link>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">{children}</main>
      </div>
    );
  }

  const items = navFor(me.user.role);
  return (
    <div className="min-h-screen">
      <a href="#content" className="sr-only z-50 rounded-full bg-white px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white px-4 py-5 md:flex">
        <Brand />
        <nav aria-label="Main" className="mt-8 flex-1">
          <Suspense>
            <SideNav items={items} />
          </Suspense>
        </nav>
        {me.user.role !== "admin" && (
          <div className="rounded-2xl bg-brand-50 p-4 text-sm">
            <p className="font-semibold text-brand-900">Need a hand?</p>
            <p className="mt-1 text-brand-800">We can call you back.</p>
            <div className="mt-2 text-brand-800">
              <CallbackButton />
            </div>
          </div>
        )}
      </aside>

      <div className="md:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-2.5 md:px-8">
            <div className="md:hidden">
              <Link href="/" aria-label="SymbioMatch home" className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white">
                <Recycle aria-hidden className="h-5 w-5" />
              </Link>
            </div>
            <HelpSearch />
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              {me.user.role !== "admin" && <AlertsBell />}
              <span className="hidden rounded-full bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-800 ring-1 ring-inset ring-accent-200 sm:inline">
                {ROLE_LABEL[me.user.role]}
              </span>
              <AccountMenu me={me} />
            </div>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-7xl px-4 pb-28 pt-6 md:px-8 md:pb-10">
          {children}
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white md:hidden">
        <Suspense>
          <BottomNav items={items} />
        </Suspense>
      </nav>
    </div>
  );
}

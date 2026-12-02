"use client";

import { Cog, FlaskConical, Leaf, Mountain, Package, TriangleAlert, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";

/* ---------- Button and field classes (shared so every page looks the same) ---------- */

export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60",
  outline:
    "inline-flex items-center justify-center gap-2 rounded-full border border-brand-600 bg-white px-4 py-2 text-sm font-medium text-brand-700 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60",
  ghost: "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100",
} as const;

export const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20";

/* ---------- Surfaces ---------- */

export function Card({ children, className = "", as: Tag = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "article" }) {
  return <Tag className={`rounded-card border border-slate-200 bg-white p-5 shadow-soft ${className}`}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, back, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode }) {
  return (
    <header className="mb-6">
      {back && (
        <Link href={back.href} className="text-sm font-medium text-brand-700 hover:underline">
          ← {back.label}
        </Link>
      )}
      <div className={`flex flex-wrap items-start justify-between gap-4 ${back ? "mt-3" : ""}`}>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight tracking-tight text-slate-900">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-slate-600">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/* ---------- Pills and chips ---------- */

export function Pill({ active, onClick, children, ...rest }: { active: boolean; onClick: () => void; children: React.ReactNode } & React.AriaAttributes) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
        active ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
      }`}
      {...rest}
    >
      {children}
    </button>
  );
}

type Tone = "neutral" | "brand" | "accent" | "info" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  brand: "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200",
  accent: "bg-accent-50 text-accent-800 ring-1 ring-inset ring-accent-200",
  info: "bg-metal-50 text-metal-700 ring-1 ring-inset ring-metal-100",
  danger: "bg-hazard-50 text-hazard-700 ring-1 ring-inset ring-hazard-100",
};

export function Chip({ tone = "neutral", icon: Icon, children, title }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {Icon && <Icon aria-hidden className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
}

/* ---------- Material families: colour + icon from the category name ---------- */

export type Family = "biomass" | "mineral" | "metal" | "chemical" | "hazard" | "other";

const FAMILY_WORDS: [Family, RegExp][] = [
  ["metal", /metal|steel|iron|scrap|alumin|copper|zinc|mill scale|foundry|slag/i],
  ["chemical", /chemic|solvent|acid|alkali|caustic|resin|plastic|polymer|oil|paint|pharma/i],
  ["biomass", /agri|crop|husk|straw|bagasse|biomass|wood|saw|organic|food|coir|coconut|residue|press ?mud|molasses|paper|pulp/i],
  ["mineral", /ash|coal|gypsum|lime|sand|stone|cement|clinker|mineral|dust|clay|marble|granite|construction|ceramic|glass/i],
];

export function familyOf(category: string, hazardous = false): Family {
  if (hazardous) return "hazard";
  return FAMILY_WORDS.find(([, re]) => re.test(category))?.[0] ?? "other";
}

export const FAMILY: Record<Family, { label: string; icon: LucideIcon; chip: string; banner: string; iconBg: string }> = {
  biomass: { label: "Biomass", icon: Leaf, chip: "bg-biomass-50 text-biomass-700", banner: "bg-biomass-100", iconBg: "bg-white/70 text-biomass-700" },
  mineral: { label: "Minerals", icon: Mountain, chip: "bg-mineral-50 text-mineral-700", banner: "bg-mineral-100", iconBg: "bg-white/70 text-mineral-700" },
  metal: { label: "Metals", icon: Cog, chip: "bg-metal-50 text-metal-700", banner: "bg-metal-100", iconBg: "bg-white/70 text-metal-700" },
  chemical: { label: "Chemicals", icon: FlaskConical, chip: "bg-chemical-50 text-chemical-700", banner: "bg-chemical-100", iconBg: "bg-white/70 text-chemical-700" },
  hazard: { label: "Hazardous", icon: TriangleAlert, chip: "bg-hazard-50 text-hazard-700", banner: "bg-hazard-100", iconBg: "bg-white/70 text-hazard-700" },
  other: { label: "Other", icon: Package, chip: "bg-slate-100 text-slate-700", banner: "bg-slate-100", iconBg: "bg-white/70 text-slate-700" },
};

/** Small coloured chip with the category name. */
export function MaterialChip({ category, hazardous = false }: { category: string; hazardous?: boolean }) {
  const f = FAMILY[familyOf(category, hazardous)];
  const Icon = f.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${f.chip}`}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {category}
    </span>
  );
}

/** Coloured strip at the top of a discovery card. */
export function MaterialBanner({ category, hazardous = false, children }: { category: string; hazardous?: boolean; children?: React.ReactNode }) {
  const f = FAMILY[familyOf(category, hazardous)];
  const Icon = f.icon;
  return (
    <div className={`flex items-center justify-between gap-2 px-4 py-3 ${f.banner}`}>
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${f.iconBg}`}>
        <Icon aria-hidden className="h-5 w-5" />
      </span>
      {children}
    </div>
  );
}

/* ---------- Score ring ---------- */

export function ScoreRing({ score, size = 56, label = "match score out of 100" }: { score: number; size?: number; label?: string }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, score));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${value} ${label}`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" className="stroke-slate-200" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="stroke-brand-600" />
      </svg>
      <span aria-hidden className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-slate-900">
        {value}
      </span>
    </div>
  );
}

/* ---------- KPI ---------- */

export function KpiCard({ label, value, hint, icon: Icon, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: LucideIcon; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Icon aria-hidden className="h-5 w-5" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </>
  );
  const cls = "block rounded-card border border-slate-200 bg-white p-5 shadow-soft";
  return href ? (
    <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-lift`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* ---------- Skeletons ---------- */

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-lg bg-slate-200/80 ${className}`} />;
}

export function SkeletonCards({ count = 3, label = "Loading…" }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-soft">
            <Skeleton className="h-14 rounded-none" />
            <div className="space-y-3 p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-8 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- AI tag with the source snippet as a tooltip ---------- */

export function AiTag({ snippet }: { snippet: string | null }) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        aria-describedby={snippet ? id : undefined}
        className="inline-flex items-center rounded-md bg-accent-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-800"
      >
        AI
      </span>
      {snippet && (
        <span
          id={id}
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl bg-slate-900 p-2.5 text-xs font-normal leading-5 text-white opacity-0 shadow-lift transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
        >
          From the document: “{snippet}”
        </span>
      )}
    </span>
  );
}

/* ---------- Horizontal stepper ---------- */

export function Stepper({ steps, current, done = false, label }: { steps: string[]; current: number; done?: boolean; label: string }) {
  return (
    <ol className="flex w-full items-start" aria-label={label}>
      {steps.map((s, i) => {
        const complete = done || i < current;
        const here = !done && i === current;
        return (
          <li key={s} className="flex min-w-0 flex-1 flex-col items-center text-center" aria-current={here ? "step" : undefined}>
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "invisible" : complete || here ? "bg-brand-600" : "bg-slate-200"}`} />
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                  complete ? "bg-brand-600 text-white" : here ? "bg-white text-brand-700 ring-2 ring-brand-600" : "bg-slate-100 text-slate-500"
                }`}
              >
                {complete ? "✓" : i + 1}
              </span>
              <span className={`h-0.5 flex-1 ${i === steps.length - 1 ? "invisible" : complete ? "bg-brand-600" : "bg-slate-200"}`} />
            </div>
            <span className={`mt-2 px-1 text-xs ${here ? "font-semibold text-slate-900" : "text-slate-600"}`}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Side drawer ---------- */

export function Drawer({ open, title, onClose, children }: { open: boolean; title: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex="0"]');
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      before?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full max-w-xl flex-col bg-canvas shadow-lift focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold text-slate-900">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Close">
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

/** Progress for the add-listing / post-a-need flows. */
export const FORM_STEPS = ["Choose how", "Add details", "Check and save"];

export function FormSteps({ current }: { current: 0 | 1 | 2 }) {
  return (
    <div className="mb-6 rounded-card border border-slate-200 bg-white px-4 py-4 shadow-soft">
      <Stepper steps={FORM_STEPS} current={current} label="Form progress" />
    </div>
  );
}

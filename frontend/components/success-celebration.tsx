"use client";

import { useEffect, useRef } from "react";

export interface CelebrationAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

interface Props {
  variant: "delivered" | "terms";
  title: string;
  /** Lines under the title. Missing values (null, undefined, "") are left out, so nothing is invented. */
  lines: (string | null | undefined)[];
  actions: CelebrationAction[];
  onClose: () => void;
}

const TERMS_SHOW_MS = 6000;

/** 12 particles on a ring: leaves and dots in brand green and amber. Fixed positions so every render is the same. */
const PARTICLES = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * 2 * Math.PI + (i % 2 ? 0.2 : 0);
  const dist = i % 3 === 0 ? 130 : i % 3 === 1 ? 105 : 85;
  return {
    leaf: i % 2 === 0,
    color: ["#237a4e", "#e08a12", "#44996c", "#f2a93b"][i % 4],
    style: {
      "--dx": `${Math.round(Math.cos(angle) * dist)}px`,
      "--dy": `${Math.round(Math.sin(angle) * dist)}px`,
      "--rot": `${(i % 2 ? -1 : 1) * (90 + i * 15)}deg`,
      animationDelay: `${250 + (i % 4) * 40}ms`,
    } as React.CSSProperties,
  };
});

/** Once-only flag per browser, e.g. `sm_celebrated_delivered_12`. Storage can be blocked (private mode), so failures count as "not yet". */
export function celebratedBefore(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markCelebrated(key: string): void {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage blocked: the celebration may show again, which is harmless.
  }
}

function CheckCircle({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" aria-hidden className="sc-pop relative block">
      <circle cx="26" cy="26" r="26" fill="#0F5132" />
      <path className="sc-check" d="M15 27 l7.5 7.5 L37 19.5" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SuccessCelebration({ variant, title, lines, actions, onClose }: Props) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const shown = lines.filter((l): l is string => typeof l === "string" && l.trim() !== "");
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (variant !== "delivered") {
      const timer = setTimeout(() => onCloseRef.current(), TERMS_SHOW_MS);
      return () => clearTimeout(timer);
    }
    const before = document.activeElement as HTMLElement | null;
    primaryRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key !== "Tab" || !dialogRef.current) return;
      // Keep keyboard focus inside the dialog while it is open.
      const buttons = [...dialogRef.current.querySelectorAll<HTMLButtonElement>("button")];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [variant]);

  const buttons = actions.map((a, i) => (
    <button
      key={a.label}
      ref={a.primary ? primaryRef : undefined}
      type="button"
      onClick={a.onClick}
      className={`sc-fade-up rounded-full px-4 py-2 text-sm font-medium ${
        a.primary ? "bg-brand-700 text-white hover:bg-brand-800" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
      style={{ animationDelay: `${900 + i * 60}ms` }}
    >
      {a.label}
    </button>
  ));

  if (variant === "terms") {
    return (
      <div
        role="dialog"
        aria-labelledby="sc-terms-title"
        className="fixed inset-x-4 bottom-20 z-[70] anim-sheet mx-auto flex max-w-sm items-center gap-3 rounded-card border border-line bg-white p-4 shadow-lift md:bottom-6"
      >
        <span aria-live="polite" className="sr-only">
          {title}
        </span>
        <div className="shrink-0">
          <CheckCircle size={40} />
        </div>
        <div className="min-w-0 flex-1">
          <p id="sc-terms-title" className="font-semibold text-slate-900">
            {title}
          </p>
          {shown.map((l) => (
            <p key={l} className="text-sm text-slate-600">
              {l}
            </p>
          ))}
        </div>
        <div className="flex shrink-0 flex-col gap-1">{buttons}</div>
      </div>
    );
  }

  const [headline, ...rest] = shown;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-canvas/95 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <span aria-live="polite" className="sr-only">
        {[title, headline].filter(Boolean).join(". ")}
      </span>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="sc-title" className="flex w-full max-w-sm flex-col items-center text-center">
        <div className="relative flex h-28 w-28 items-center justify-center">
          {[0, 1, 2].map((r) => (
            <span key={r} aria-hidden className="sc-ripple absolute inset-0 rounded-full border-2 border-brand-400" style={{ animationDelay: `${200 + r * 280}ms` }} />
          ))}
          {PARTICLES.map((p, i) => (
            <span key={i} aria-hidden className="sc-burst absolute left-1/2 top-1/2 -ml-1.5 -mt-1.5" style={p.style}>
              {p.leaf ? (
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <path d="M1 11 C1 4 5 1 11 1 C11 7 8 11 1 11 Z" fill={p.color} />
                </svg>
              ) : (
                <span className="block h-2 w-2 rounded-full" style={{ background: p.color }} />
              )}
            </span>
          ))}
          <CheckCircle size={96} />
        </div>
        <h2 id="sc-title" className="sc-fade-up mt-6 text-3xl font-bold text-slate-900" style={{ animationDelay: "600ms" }}>
          {title}
        </h2>
        {headline && (
          <p className="sc-fade-up mt-2 text-base text-slate-800" style={{ animationDelay: "700ms" }}>
            {headline}
          </p>
        )}
        {rest.map((l, i) => (
          <p key={l} className="sc-fade-up mt-1 text-sm text-slate-600" style={{ animationDelay: `${780 + i * 60}ms` }}>
            {l}
          </p>
        ))}
        <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center">{buttons}</div>
      </div>
    </div>
  );
}

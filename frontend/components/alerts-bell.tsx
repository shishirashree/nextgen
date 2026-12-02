"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { AlertItem, AlertsResult } from "@/lib/types";

const REFRESH_MS = 60_000;

/** Match alerts for the logged-in buyer or supplier, with an unseen count. Opening one marks it as seen. */
export function AlertsBell() {
  const router = useRouter();
  const [data, setData] = useState<AlertsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<AlertsResult>("/alerts"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = async (alert: AlertItem) => {
    setOpen(false);
    if (!alert.seen) {
      try {
        await api(`/alerts/${alert.id}/seen`, { method: "POST" });
      } catch {
        // Still open the match; the alert stays unseen and can be marked later.
      }
      load();
    }
    router.push(alert.link);
  };

  const markAll = async () => {
    try {
      await api("/alerts/seen", { method: "POST" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const unseen = data?.unseen ?? 0;
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
        aria-expanded={open}
        aria-label={unseen > 0 ? `Alerts, ${unseen} new` : "Alerts"}
        className="relative rounded-full border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" strokeLinejoin="round" />
          <path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" strokeLinecap="round" />
        </svg>
        {unseen > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-brand-700 px-1 text-center text-xs font-semibold leading-5 text-white">
            {unseen > 99 ? "99+" : unseen}
          </span>
        )}
      </button>

      {open && (
        <div className="anim-pop absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-white shadow-lift sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <p className="text-sm font-semibold text-slate-900">Alerts</p>
            {unseen > 0 && (
              <button onClick={markAll} className="text-xs font-medium text-brand-700 underline">
                Mark all as seen
              </button>
            )}
          </div>
          {error && (
            <p className="px-4 py-3 text-sm text-hazard-700" role="alert">
              {error}
            </p>
          )}
          {!error && data === null && <p className="px-4 py-3 text-sm text-slate-500">Loading alerts…</p>}
          {data && data.alerts.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-slate-500">No alerts yet. You&apos;ll hear here when a new match turns up near you.</p>
          )}
          {data && data.alerts.length > 0 && (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.alerts.map((a) => (
                <li key={a.id}>
                  <button onClick={() => go(a)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${a.seen ? "" : "bg-brand-50/50"}`}>
                    <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.seen ? "bg-transparent" : "bg-brand-700"}`} />
                    <span className="min-w-0">
                      <span className={`block text-sm ${a.seen ? "text-slate-700" : "font-medium text-slate-900"}`}>{a.title}</span>
                      <span className="block text-sm text-slate-600">{a.detail}</span>
                      <span className="block text-xs text-slate-500">{dateTime(a.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Potential matches — companies must verify technical suitability.</p>
        </div>
      )}
    </div>
  );
}

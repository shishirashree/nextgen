"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState } from "react";

type Kind = "success" | "error";
interface Toast {
  id: number;
  kind: Kind;
  text: string;
}

const ToastContext = createContext<((text: string, kind?: Kind) => void) | null>(null);
const SHOW_MS = 4500;

/** Short confirmations in the bottom-left corner. Screen readers hear them through a live region. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (text: string, kind: Kind = "success") => {
      const id = next.current++;
      setToasts((t) => [...t.slice(-2), { id, kind, text }]);
      setTimeout(() => dismiss(id), SHOW_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-20 left-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-4">
        {toasts.map((t) => {
          const Icon = t.kind === "success" ? CircleCheck : CircleAlert;
          return (
            <div
              key={t.id}
              role={t.kind === "error" ? "alert" : "status"}
              className="anim-sheet pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-white p-3 text-sm text-slate-800 shadow-lift"
            >
              <Icon aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 ${t.kind === "success" ? "text-brand-600" : "text-hazard-700"}`} />
              <p className="flex-1">{t.text}</p>
              <button type="button" onClick={() => dismiss(t.id)} className="rounded-full p-0.5 text-slate-500 hover:bg-slate-100" aria-label="Dismiss">
                <X aria-hidden className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): (text: string, kind?: Kind) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

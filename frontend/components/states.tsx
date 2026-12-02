import { CircleAlert, Inbox, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "./ui";

/** Skeleton rows while data loads; the label is read out to screen readers. */
export function Loading({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-4">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-card border border-slate-200 bg-white p-4 shadow-soft">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-3 h-3 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-card border border-hazard-100 bg-hazard-50 p-4 text-sm text-hazard-700" role="alert">
      <CircleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p>{message}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-2 font-semibold underline">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** Friendly empty state with at most one call to action. */
export function Empty({
  title,
  children,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  children?: React.ReactNode;
  action?: { href: string; label: string };
  icon?: LucideIcon;
}) {
  return (
    <div className="rounded-card border border-dashed border-slate-300 bg-white p-8 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <Icon aria-hidden className="h-6 w-6" />
      </span>
      <p className="mt-3 font-semibold text-slate-900">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-slate-600">{children}</div>}
      {action && (
        <Link
          href={action.href}
          className="mt-4 inline-flex items-center justify-center rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

import { cn } from "@/lib/format";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#123C32" />
      <path d="M10 20.5a6.5 6.5 0 0 1 6.5-6.5H22" stroke="#16A36A" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M22 11.5a6.5 6.5 0 0 1-6.5 6.5H10" stroke="#F7F9F6" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="22" cy="14" r="2.2" fill="#16A36A" />
      <circle cx="10" cy="18" r="2.2" fill="#F7F9F6" />
    </svg>
  );
}

export function Logo({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("font-display text-lg font-bold tracking-tight", light ? "text-white" : "text-forest")}>
        Symbio<span className="text-emerald">Match</span>
      </span>
    </span>
  );
}

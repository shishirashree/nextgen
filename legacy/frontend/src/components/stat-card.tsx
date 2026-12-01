import { cn } from "@/lib/format";

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "animate-fade-up rounded-2xl border p-5 shadow-card",
        accent ? "border-forest bg-forest text-white" : "border-line/70 bg-white",
        className,
      )}
    >
      <div className="flex items-start justify-between">
        <p className={cn("text-[13px] font-medium", accent ? "text-white/70" : "text-ink-muted")}>{label}</p>
        <span className={cn("grid size-9 place-items-center rounded-xl", accent ? "bg-white/10 text-emerald" : "bg-emerald-50 text-emerald-600")}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      <p className="mt-2 font-display text-[26px] font-bold leading-tight tabular">{value}</p>
      {sub && <p className={cn("mt-1 text-xs", accent ? "text-white/60" : "text-ink-muted")}>{sub}</p>}
    </div>
  );
}

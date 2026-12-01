import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/format";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5",
  {
    variants: {
      tone: {
        green: "bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald/20",
        amber: "bg-amber-50 text-amber ring-1 ring-inset ring-amber/25",
        red: "bg-danger-50 text-danger ring-1 ring-inset ring-danger/20",
        blue: "bg-sky-50 text-sky ring-1 ring-inset ring-sky/20",
        grey: "bg-mist text-ink-muted ring-1 ring-inset ring-line",
        dark: "bg-forest text-white",
        demo: "bg-white text-ink-muted ring-1 ring-inset ring-dashed ring-line border border-dashed border-ink-muted/30",
      },
    },
    defaultVariants: { tone: "grey" },
  },
);

export function Badge({
  className,
  tone,
  ...p
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      title="Illustrative demonstration record — not a real company or verified data"
      className={cn(
        "inline-flex items-center rounded-md border border-dashed border-ink-muted/40 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-ink-muted",
        className,
      )}
    >
      Demo
    </span>
  );
}

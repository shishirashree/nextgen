import { Factory, FileText, MapPin } from "lucide-react";
import Link from "next/link";
import { ReviewBadge } from "@/components/status";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { inr, km, tonnes } from "@/lib/format";
import type { Listing } from "@/lib/types";

export function ListingCard({ l, actions }: { l: Listing; actions?: React.ReactNode }) {
  const norm = l.ai_normalized;
  const reclassified = norm && norm.category_slug !== l.category.slug && norm.category_slug !== "other";
  return (
    <div className="group flex flex-col rounded-2xl border border-line/70 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone="green">{l.category.name}</Badge>
            {reclassified && <Badge tone="blue" title={norm!.engine}>Normalised: {norm!.material_name}</Badge>}
            {l.is_demo && <DemoBadge />}
          </div>
          <Link href={`/app/listings/${l.id}`} className="block truncate font-semibold text-ink hover:text-emerald-600">
            {l.name}
          </Link>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-muted">
            <Factory className="size-3.5 shrink-0" /> {l.facility.name}
          </p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-paper p-3 text-center">
        <div>
          <dt className="text-[11px] text-ink-muted">Available</dt>
          <dd className="font-display text-sm font-bold tabular">{tonnes(l.quantity_tonnes)}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-muted">Price</dt>
          <dd className="font-display text-sm font-bold tabular">{inr(l.price_per_tonne)}/t</dd>
        </div>
        <div>
          <dt className="text-[11px] text-ink-muted">{l.straight_line_km != null ? "Straight-line" : "Location"}</dt>
          <dd className="truncate font-display text-sm font-bold tabular">
            {l.straight_line_km != null ? km(l.straight_line_km) : l.facility.city}
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{l.facility.city}</span>
        <span className="inline-flex items-center gap-1"><FileText className="size-3.5" />{Object.keys(l.specifications).length} specs · {l.documents.length} docs</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <ReviewBadge status={l.review_status} />
        {actions}
      </div>
    </div>
  );
}

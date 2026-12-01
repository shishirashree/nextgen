"use client";

import { Pencil, PackagePlus, Plus, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { RoleGate } from "@/components/app-shell";
import { ListingCard } from "@/components/listing/listing-card";
import { MatchLabelBadge } from "@/components/status";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { cn, km, tonnes } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Listing, MatchLabel } from "@/lib/types";

interface Buyer {
  requirement_id: number;
  buyer_organization: string;
  material: string;
  quantity_tonnes: number;
  application: string | null;
  location_name: string;
  distance_km: number;
  score: number;
  label: MatchLabel;
  is_demo: boolean;
}

function PotentialBuyers({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const { data, loading, error } = useApi<Buyer[]>(`/listings/${listing.id}/potential-buyers`);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Potential buyers" description={`Active buyer requirements that ${listing.name} passes all filters for.`} className="max-w-2xl">
        {loading ? (
          <Skeleton className="h-32" />
        ) : error ? (
          <ErrorState message={error} />
        ) : !data?.length ? (
          <EmptyState icon={Users} title="No matching buyer requirements right now" className="py-8" />
        ) : (
          <ul className="divide-y divide-line">
            {data.map((b) => (
              <li key={b.requirement_id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold">{b.buyer_organization} {b.is_demo && <DemoBadge />}</p>
                  <p className="text-xs text-ink-muted">{b.material} · {tonnes(b.quantity_tonnes)} · {b.application ?? "—"} · {b.location_name.split(",")[0]} ({km(b.distance_km)} straight-line)</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-display font-bold tabular">{Math.round(b.score)}</span>
                  <MatchLabelBadge label={b.label} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ListingsInner() {
  const params = useSearchParams();
  const highlight = Number(params.get("highlight"));
  const { data, error, loading, reload, setData } = useApi<Listing[]>("/listings/mine");
  const [buyersFor, setBuyersFor] = useState<Listing | null>(null);

  const del = async (l: Listing) => {
    if (!confirm(`Delete “${l.name}”? This also removes its match results and quote requests.`)) return;
    try {
      await api(`/listings/${l.id}`, { method: "DELETE" });
      setData((data ?? []).filter((x) => x.id !== l.id));
      toast.success("Listing deleted");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Supplier portal"
        title="Your by-product listings"
        description="Manage what you offer. Each listing is normalised for matching and visible to buyers and reviewers."
        actions={<Button asChild><Link href="/app/listings/new"><Plus /> New listing</Link></Button>}
      />
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64" />)}</div>
      ) : !data?.length ? (
        <EmptyState
          icon={PackagePlus}
          title="No listings yet"
          description="List fly ash, slag, biomass or any other by-product so nearby industries can discover it."
          action={<Button asChild><Link href="/app/listings/new">List your first by-product</Link></Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((l) => (
            <div key={l.id} className={cn("rounded-2xl", l.id === highlight && "ring-4 ring-emerald/30")}>
              <ListingCard
                l={l}
                actions={
                  <div className="flex gap-1">
                    <Button size="sm" variant="subtle" onClick={() => setBuyersFor(l)}><Users /> Buyers</Button>
                    <Button asChild size="icon" variant="ghost" aria-label="Edit"><Link href={`/app/listings/${l.id}/edit`}><Pencil /></Link></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => del(l)}><Trash2 className="text-danger" /></Button>
                  </div>
                }
              />
            </div>
          ))}
        </div>
      )}
      {buyersFor && <PotentialBuyers listing={buyersFor} onClose={() => setBuyersFor(null)} />}
    </>
  );
}

export default function ListingsPage() {
  return (
    <RoleGate roles={["supplier"]}>
      <Suspense>
        <ListingsInner />
      </Suspense>
    </RoleGate>
  );
}

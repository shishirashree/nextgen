"use client";

import { Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/states";
import { api } from "@/lib/api";
import { FREIGHT_DISCLAIMER } from "@/lib/cost";
import { inr, km } from "@/lib/format";
import type { EstimateSnapshot, Listing } from "@/lib/types";

export function QuoteDialog({
  open,
  onOpenChange,
  listing,
  requirementId,
  defaultQuantity,
  defaultApplication,
  snapshot,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  listing: Listing;
  requirementId?: number | null;
  defaultQuantity?: number;
  defaultApplication?: string | null;
  snapshot?: EstimateSnapshot | null;
}) {
  const [qty, setQty] = useState(String(defaultQuantity ?? ""));
  const [app, setApp] = useState(defaultApplication ?? "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/requests", {
        method: "POST",
        json: {
          listing_id: listing.id,
          requirement_id: requirementId ?? null,
          quantity_tonnes: Number(qty),
          application: app || null,
          message: msg || null,
          estimate_snapshot: snapshot ?? null,
        },
      });
      setDone(true);
      toast.success(`Quote request sent to ${listing.supplier.organization}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) setDone(false);
      }}
    >
      <DialogContent title={done ? "Quote request sent" : "Request a quote"} description={`${listing.name} · ${listing.facility.name}`}>
        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">
              {listing.supplier.organization} has been notified. Track the status (pending → accepted / rejected → completed) under Connection Requests.
            </p>
            <div className="flex gap-2">
              <Button asChild><Link href="/app/requests">View requests</Link></Button>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {snapshot && snapshot.delivered_cost_per_tonne != null && (
              <div className="rounded-xl bg-paper p-3 text-sm">
                <div className="flex justify-between"><span className="text-ink-muted">Road distance (OSRM)</span><span className="tabular">{km(snapshot.road_distance_km)}</span></div>
                <div className="flex justify-between"><span className="text-ink-muted">Est. delivered cost</span><span className="font-semibold tabular">{inr(snapshot.delivered_cost_per_tonne)}/t</span></div>
                <p className="mt-1.5 text-[11px] text-ink-muted">This estimate is attached for reference. {FREIGHT_DISCLAIMER}</p>
              </div>
            )}
            <Field label="Required quantity (tonnes)">
              <Input type="number" min={1} step="any" required value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label="Intended application">
              <Input value={app} onChange={(e) => setApp(e.target.value)} placeholder="e.g. Brick manufacturing" />
            </Field>
            <Field label="Additional message" optional>
              <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Delivery schedule, test certificates you need, site visit request…" />
            </Field>
            {Number(qty) > listing.quantity_tonnes && (
              <Notice tone="warn">Requested quantity exceeds the {listing.quantity_tonnes.toLocaleString("en-IN")} t listed as available.</Notice>
            )}
            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
            <Button type="submit" className="w-full" loading={busy}><Send /> Send quote request</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

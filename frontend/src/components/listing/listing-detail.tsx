"use client";

import { Bot, Building2, FileText, Mail, MapPin, Phone, Quote, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReviewBadge } from "@/components/status";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { api, downloadDocument } from "@/lib/api";
import { inr, REVIEW_LABEL, timeAgo, tonnes } from "@/lib/format";
import type { Listing } from "@/lib/types";

export function ListingDetail({ l, onChange, canRenormalize }: { l: Listing; onChange?: (l: Listing) => void; canRenormalize?: boolean }) {
  const norm = l.ai_normalized;
  const [busy, setBusy] = useState(false);

  const renorm = async () => {
    setBusy(true);
    try {
      const u = await api<Listing>(`/listings/${l.id}/renormalize`, { method: "POST" });
      onChange?.(u);
      toast.success(`Normalised with ${u.ai_normalized?.engine}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="green">{l.category.name}</Badge>
          <ReviewBadge status={l.review_status} />
          {l.is_demo && <DemoBadge />}
        </div>
        <h2 className="mt-2 text-xl font-bold">{l.name}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          <span className="inline-flex items-center gap-1.5"><Building2 className="size-4" />{l.facility.name}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{l.facility.city} ({l.facility.latitude.toFixed(4)}, {l.facility.longitude.toFixed(4)})</span>
        </p>
        {l.facility.coordinates_note && <p className="mt-1 text-xs text-ink-muted">{l.facility.coordinates_note}</p>}
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Available", tonnes(l.quantity_tonnes)],
            ["Price", `${inr(l.price_per_tonne)}/t`],
            ["Source", l.source_industry],
            ["Physical state", l.physical_state ?? "Not specified"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-paper p-3">
              <dt className="text-[11px] text-ink-muted">{k}</dt>
              <dd className="truncate font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Quote className="size-4 text-ink-muted" /> Original description</CardTitle>
            <CardDescription>Exactly as written by the supplier.</CardDescription>
          </CardHeader>
          <CardContent>
            {l.description ? <p className="rounded-xl bg-paper p-4 text-sm italic leading-relaxed">“{l.description}”</p> : <p className="text-sm text-ink-muted">No description provided.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-start justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><Bot className="size-4 text-ink-muted" /> Normalised fields</CardTitle>
              <CardDescription>{norm ? norm.engine : "Not yet normalised"} — machine-extracted, unverified.</CardDescription>
            </div>
            {canRenormalize && <Button size="sm" variant="outline" onClick={renorm} loading={busy}><RefreshCw /> Re-run</Button>}
          </CardHeader>
          <CardContent>
            {norm && (
              <>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-ink-muted">Material</dt><dd className="font-medium">{norm.material_name}</dd>
                  <dt className="text-ink-muted">Category</dt><dd className="font-medium">{norm.material_group}</dd>
                  <dt className="text-ink-muted">Source</dt><dd className="font-medium">{norm.source_process ?? <span className="text-ink-muted">Not stated</span>}</dd>
                  <dt className="text-ink-muted">Form</dt><dd className="font-medium">{norm.physical_form ?? <span className="text-ink-muted">Not stated</span>}</dd>
                  <dt className="text-ink-muted">Confidence</dt><dd className="font-medium capitalize">{norm.confidence}</dd>
                </dl>
                {norm.extracted_specs.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-semibold text-ink-muted">Values stated in description</p>
                    <ul className="mt-1 space-y-1 text-sm">
                      {norm.extracted_specs.map((s) => <li key={s.key}>{s.key}: <span className="font-medium">{s.value}{s.unit}</span> <span className="text-xs text-ink-muted">— “{s.quote}”</span></li>)}
                    </ul>
                  </div>
                )}
                {norm.notes && <p className="mt-3 text-xs text-ink-muted">{norm.notes}</p>}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Technical specifications</CardTitle>
            <CardDescription>Supplier-reported values. Not independently verified.</CardDescription>
          </CardHeader>
          <CardContent>
            {Object.keys(l.specifications).length === 0 ? (
              <p className="text-sm text-ink-muted">No specifications provided.</p>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(l.specifications).map(([k, s]) => (
                    <tr key={k} className="border-b border-line last:border-0">
                      <th className="py-2 pr-4 text-left font-normal text-ink-muted">{s.label}</th>
                      <td className="py-2 font-medium tabular">{typeof s.value === "number" ? `${s.value}${s.unit ?? ""}` : s.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {l.missing_fields.length > 0 && (
              <Notice tone="warn" icon={TriangleAlert} className="mt-4">
                <span className="font-semibold">Missing information:</span> {l.missing_fields.join(", ")}.
              </Notice>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Documents & contact</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {l.documents.length === 0 ? (
              <p className="text-sm text-ink-muted">No supporting documents uploaded.</p>
            ) : (
              <ul className="space-y-2">
                {l.documents.map((d) => (
                  <li key={d.id}>
                    <button
                      onClick={() => downloadDocument(l.id, d.id, d.name).catch((e) => toast.error(e.message))}
                      className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left text-sm transition hover:bg-paper"
                    >
                      <FileText className="size-5 text-emerald-600" />
                      <span className="flex-1 truncate">{d.name}</span>
                      {d.size != null && <span className="text-xs text-ink-muted">{(d.size / 1024).toFixed(1)} KB</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {l.contact && (
              <div className="space-y-1.5 border-t border-line pt-4 text-sm">
                <p className="font-semibold">{l.supplier.organization}</p>
                {l.contact.name && <p className="text-ink-muted">{l.contact.name}</p>}
                {l.contact.email && <p className="flex items-center gap-2"><Mail className="size-4 text-ink-muted" />{l.contact.email}</p>}
                {l.contact.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-ink-muted" />{l.contact.phone}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {l.reviews && (
        <Card>
          <CardHeader><CardTitle>Technical review history</CardTitle></CardHeader>
          <CardContent>
            {l.reviews.length === 0 ? (
              <p className="text-sm text-ink-muted">Not yet reviewed.</p>
            ) : (
              <ol className="space-y-4">
                {l.reviews.map((r) => (
                  <li key={r.id} className="border-l-2 border-emerald/40 pl-4">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{REVIEW_LABEL[r.status]}</span>
                      <span className="text-xs text-ink-muted">by {r.reviewer} · {timeAgo(r.created_at)}</span>
                    </div>
                    {r.notes && <p className="mt-1 text-sm text-ink-muted">{r.notes}</p>}
                    {r.missing_fields.length > 0 && <p className="mt-1 text-xs text-amber">Requested: {r.missing_fields.join(", ")}</p>}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 text-[11px] text-ink-muted">Technical reviews assess completeness of information only. They are not safety certifications or regulatory approvals.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

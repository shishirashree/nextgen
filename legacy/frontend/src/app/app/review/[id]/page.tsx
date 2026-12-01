"use client";

import { ArrowLeft, CheckCircle2, ClipboardCheck, Clock, FileWarning, FlaskConical } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { RoleGate } from "@/components/app-shell";
import { ListingDetail } from "@/components/listing/listing-detail";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/form";
import { ErrorState, Notice, PageSkeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { Listing, ReviewStatus } from "@/lib/types";

const OPTIONS: { value: ReviewStatus; label: string; icon: typeof Clock; tone: string }[] = [
  { value: "information_complete", label: "Information complete", icon: CheckCircle2, tone: "text-emerald-600" },
  { value: "more_information_required", label: "More information required", icon: FileWarning, tone: "text-amber" },
  { value: "lab_verification_recommended", label: "Laboratory verification recommended", icon: FlaskConical, tone: "text-sky" },
  { value: "review_pending", label: "Technical review pending", icon: Clock, tone: "text-ink-muted" },
];

const GAP_OPTIONS = ["Moisture content", "Purity", "Chemical composition", "Physical state", "Particle size distribution", "Loss on ignition", "Heavy metals / leachate test", "Supporting documents", "Batch variability data"];

export default function ReviewDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload, setData } = useApi<Listing>(`/listings/${id}`);
  const [status, setStatus] = useState<ReviewStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [gaps, setGaps] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  const selectedGaps = gaps ?? data.missing_fields.filter((g) => GAP_OPTIONS.includes(g));
  const current = status ?? data.review_status;

  const submit = async () => {
    setBusy(true);
    try {
      const u = await api<Listing>(`/review/listings/${data.id}`, { method: "POST", json: { status: current, notes: notes || null, missing_fields: selectedGaps } });
      setData(u);
      setNotes("");
      toast.success("Review recorded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <RoleGate roles={["reviewer"]}>
      <Button variant="ghost" size="sm" className="mb-4" onClick={() => router.push("/app/review")}><ArrowLeft /> Review queue</Button>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <ListingDetail l={data} onChange={setData} />
        <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ClipboardCheck className="size-4" /> Record a review</CardTitle>
              <CardDescription>Assess information completeness for buyers.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2" role="radiogroup">
                {OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    role="radio"
                    aria-checked={current === o.value}
                    onClick={() => setStatus(o.value)}
                    className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition", current === o.value ? "border-emerald bg-emerald-50/50 ring-4 ring-emerald/10" : "border-line hover:bg-paper")}
                  >
                    <o.icon className={cn("size-5", o.tone)} /> {o.label}
                  </button>
                ))}
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium">Information to request</p>
                <div className="flex flex-wrap gap-1.5">
                  {GAP_OPTIONS.map((g) => {
                    const on = selectedGaps.includes(g);
                    return (
                      <button key={g} onClick={() => setGaps(on ? selectedGaps.filter((x) => x !== g) : [...selectedGaps, g])} className={cn("rounded-full px-2.5 py-1 text-xs transition", on ? "bg-amber-50 text-amber ring-1 ring-amber/30" : "bg-mist text-ink-muted hover:text-ink")}>
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>
              <Textarea placeholder="Review notes for the supplier and buyers…" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Button className="w-full" onClick={submit} loading={busy}>Save review</Button>
            </CardContent>
          </Card>
          <Notice tone="neutral">Reviews never constitute an automated safety certification or regulatory approval.</Notice>
        </div>
      </div>
    </RoleGate>
  );
}

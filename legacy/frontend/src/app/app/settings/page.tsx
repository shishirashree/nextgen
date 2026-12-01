"use client";

import { Bot, Route, Scale, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FreightControl } from "@/components/cost-breakdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { Slider } from "@/components/ui/slider";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFreightRate, useMeta } from "@/lib/hooks";
import type { User, WeightKey, Weights } from "@/lib/types";

const WEIGHT_LABELS: Record<WeightKey, string> = {
  category: "Material / category similarity",
  quantity: "Quantity suitability",
  specification: "Specification completeness & alignment",
  price: "Price suitability",
  location: "Location suitability",
};

export default function SettingsPage() {
  const { user, setUser } = useAuth();
  const meta = useMeta();
  const { rate, setRate, isDefault } = useFreightRate();
  const [profile, setProfile] = useState({ full_name: "", organization: "", phone: "" });
  const [weights, setWeights] = useState<Weights | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setProfile({ full_name: user.full_name, organization: user.organization, phone: user.phone ?? "" });
      setWeights(user.matching_weights);
    }
  }, [user]);

  if (!user || !weights) return null;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);

  const save = async (kind: "profile" | "weights", body: object) => {
    setBusy(kind);
    try {
      const u = await api<User>("/users/me", { method: "PATCH", json: body });
      setUser(u);
      toast.success(kind === "profile" ? "Profile updated" : "Matching weights saved — re-run a requirement to apply them");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Profile and settings" title="Settings" description="Your industrial profile, cost assumptions and matching preferences." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><UserRound className="size-4" /> Industrial profile</CardTitle>
            <CardDescription>{user.email} · {user.role}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save("profile", profile); }}>
              <Field label="Full name"><Input required minLength={2} value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} /></Field>
              <Field label="Organisation"><Input required minLength={2} value={profile.organization} onChange={(e) => setProfile({ ...profile, organization: e.target.value })} /></Field>
              <Field label="Phone" optional><Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
              <Button type="submit" loading={busy === "profile"}>Save profile</Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Route className="size-4" /> Delivered-cost assumption</CardTitle>
              <CardDescription>Used in the map and supplier comparison.</CardDescription>
            </CardHeader>
            <CardContent>{rate != null && <FreightControl rate={rate} onChange={setRate} isDefault={isDefault} />}</CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Bot className="size-4" /> Platform services</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between gap-4"><span className="text-ink-muted">Material normaliser</span><span className="text-right font-medium">{meta?.normalizer_label ?? "…"}</span></div>
              <div className="flex justify-between gap-4"><span className="text-ink-muted">Road routing</span><span className="text-right font-medium">{meta ? `${meta.routing.provider} · ${meta.routing.base_url.replace("https://", "")}` : "…"}</span></div>
              <div className="flex justify-between gap-4"><span className="text-ink-muted">Map tiles</span><span className="text-right font-medium">OpenStreetMap via MapLibre</span></div>
              <div className="flex justify-between gap-4"><span className="text-ink-muted">Spatial search</span><span className="text-right font-medium">PostgreSQL + PostGIS</span></div>
            </CardContent>
          </Card>
        </div>

        {user.role === "buyer" && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Scale className="size-4" /> Matching weights</CardTitle>
              <CardDescription>How much each criterion contributes to the match score. Weights are normalised to 100%.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
                {(Object.keys(WEIGHT_LABELS) as WeightKey[]).map((k) => (
                  <div key={k}>
                    <div className="mb-2 flex justify-between text-sm">
                      <span className="font-medium">{WEIGHT_LABELS[k]}</span>
                      <span className="tabular text-ink-muted">{weights[k]} <span className="text-xs">({total ? Math.round((weights[k] / total) * 100) : 0}%)</span></span>
                    </div>
                    <Slider label={WEIGHT_LABELS[k]} value={weights[k]} min={0} max={60} step={1} onChange={(v) => setWeights({ ...weights, [k]: v })} />
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button onClick={() => save("weights", { matching_weights: weights })} loading={busy === "weights"} disabled={total === 0}>Save weights</Button>
                <Button variant="outline" onClick={() => meta && setWeights(meta.default_weights)}>Reset to defaults (35/25/20/10/10)</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}

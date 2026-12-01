"use client";

import { ClipboardList, Info, Map, PackageSearch, Search, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ListingCard } from "@/components/listing/listing-card";
import { LocationPicker, type LocationValue } from "@/components/location-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { Slider } from "@/components/ui/slider";
import { EmptyState, ErrorState, Notice, Skeleton } from "@/components/ui/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi, useMeta } from "@/lib/hooks";
import type { Category, Listing, Requirement } from "@/lib/types";

const EXAMPLE = {
  material_text: "Fly ash",
  category_slug: "fly_ash",
  quantity_tonnes: "500",
  max_price_per_tonne: "800",
  location: { name: "Kunigal, Karnataka", lat: 13.023, lng: 77.029 } as LocationValue,
  radius_km: 100,
  application: "Brick manufacturing",
  moisture_pct_max: "5",
  purity_pct_min: "",
  loi_pct_max: "",
  additional_requirements: "Dry fly ash preferred for fly-ash brick production; bulker delivery.",
};

const BLANK = {
  material_text: "",
  category_slug: "",
  quantity_tonnes: "",
  max_price_per_tonne: "",
  location: { name: "Kunigal, Karnataka", lat: 13.023, lng: 77.029 } as LocationValue,
  radius_km: 100,
  application: "",
  moisture_pct_max: "",
  purity_pct_min: "",
  loi_pct_max: "",
  additional_requirements: "",
};

function RequirementForm({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const meta = useMeta();
  const [f, setF] = useState(BLANK);
  const [includeRelated, setIncludeRelated] = useState(false);
  const [allowPartial, setAllowPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.location.lat === "" || f.location.lng === "") {
      setError("Please provide the delivery location coordinates.");
      return;
    }
    setBusy(true);
    setError(null);
    const numOrNull = (v: string) => (v === "" ? null : Number(v));
    try {
      const r = await api<Requirement>("/requirements", {
        method: "POST",
        json: {
          material_text: f.material_text,
          category_slug: f.category_slug || null,
          quantity_tonnes: Number(f.quantity_tonnes),
          max_price_per_tonne: numOrNull(f.max_price_per_tonne),
          location_name: f.location.name,
          latitude: f.location.lat,
          longitude: f.location.lng,
          radius_km: f.radius_km,
          application: f.application || null,
          required_specs: {
            moisture_pct_max: numOrNull(f.moisture_pct_max),
            purity_pct_min: numOrNull(f.purity_pct_min),
            loi_pct_max: numOrNull(f.loi_pct_max),
          },
          additional_requirements: f.additional_requirements || null,
          include_related: includeRelated,
          allow_partial: allowPartial,
        },
      });
      toast.success(`Matching complete — ${r.match_count} potential ${r.match_count === 1 ? "match" : "matches"} found`);
      router.push(`/app/matches?req=${r.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>Material requirement</CardTitle>
            <CardDescription>Describe what you need. Wording can be informal — it is normalised before matching.</CardDescription>
          </div>
          <Button type="button" variant="subtle" size="sm" onClick={() => { setF(EXAMPLE); setIncludeRelated(false); setAllowPartial(false); }}>
            <Wand2 /> Fill demo example
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Required material" hint="e.g. “fly ash”, “GGBS”, “paddy husk”">
              <Input required minLength={2} value={f.material_text} onChange={set("material_text")} placeholder="Fly ash" />
            </Field>
            <Field label="Material category" optional hint="Leave on auto-detect to let the normaliser classify it">
              <Select value={f.category_slug} onChange={set("category_slug")}>
                <option value="">Auto-detect from description</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Required quantity (tonnes)">
              <Input type="number" min={1} step="any" required value={f.quantity_tonnes} onChange={set("quantity_tonnes")} placeholder="500" />
            </Field>
            <Field label="Maximum material price (₹ / tonne)" optional hint="Ex-works material price, excluding freight">
              <Input type="number" min={0} step="any" value={f.max_price_per_tonne} onChange={set("max_price_per_tonne")} placeholder="800" />
            </Field>
            <Field label="Intended application" optional className="sm:col-span-2">
              <Input value={f.application} onChange={set("application")} placeholder="Brick manufacturing" />
            </Field>
          </div>

          <div className="rounded-2xl border border-line p-4">
            <p className="text-sm font-semibold">Required specifications <span className="ml-1 text-xs font-normal text-ink-muted">Optional</span></p>
            <p className="mt-0.5 text-xs text-ink-muted">Listings that state a value outside these limits are excluded. Listings that don&apos;t state a value are kept but flagged — missing data is never treated as a match.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Max moisture (%)"><Input type="number" min={0} max={100} step="any" value={f.moisture_pct_max} onChange={set("moisture_pct_max")} /></Field>
              <Field label="Min purity (%)"><Input type="number" min={0} max={100} step="any" value={f.purity_pct_min} onChange={set("purity_pct_min")} /></Field>
              <Field label="Max loss on ignition (%)"><Input type="number" min={0} max={100} step="any" value={f.loi_pct_max} onChange={set("loi_pct_max")} /></Field>
            </div>
          </div>

          <Field label="Additional requirements" optional>
            <Textarea value={f.additional_requirements} onChange={set("additional_requirements")} placeholder="Delivery format, frequency, testing expectations…" />
          </Field>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Where & how far</CardTitle>
            <CardDescription>Delivery point used for radius search and road routing.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <LocationPicker label="Preferred location" value={f.location} onChange={(location) => setF({ ...f, location })} required />
            <div>
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium">Maximum search radius</span>
                <span className="font-display font-bold tabular">{f.radius_km} km</span>
              </div>
              <Slider label="Search radius" value={f.radius_km} min={10} max={300} step={5} onChange={(v) => setF({ ...f, radius_km: v })} />
              <p className="mt-2 text-xs text-ink-muted">Radius filter uses PostGIS geodesic distance. Costs use actual road distance from OSRM.</p>
            </div>
            <div className="space-y-2">
              <Checkbox label="Include related materials" description="e.g. bottom ash when searching fly ash (scored lower)" checked={includeRelated} onChange={(e) => setIncludeRelated(e.target.checked)} />
              <Checkbox label="Allow partial supply" description="Keep suppliers who can cover only part of the quantity" checked={allowPartial} onChange={(e) => setAllowPartial(e.target.checked)} />
            </div>
          </CardContent>
        </Card>
        <Notice icon={Info}>
          Normaliser: <span className="font-semibold">{meta?.normalizer_label ?? "…"}</span>. Results are preliminary recommendations — they never certify chemical compatibility, safety or regulatory compliance.
        </Notice>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          <Sparkles /> Find potential matches
        </Button>
      </div>
    </form>
  );
}

function Browse({ categories }: { categories: Category[] }) {
  const params = useSearchParams();
  const meta = useMeta();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [cat, setCat] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minQty, setMinQty] = useState("");
  const [origin, setOrigin] = useState("Kunigal, Karnataka");
  const [radius, setRadius] = useState(150);
  const [submitted, setSubmitted] = useState(0);

  const place = meta?.places.find((p) => p.name === origin);
  const path = useMemo(() => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (cat) sp.set("category", cat);
    if (maxPrice) sp.set("max_price", maxPrice);
    if (minQty) sp.set("min_qty", minQty);
    if (place) {
      sp.set("near_lat", String(place.lat));
      sp.set("near_lng", String(place.lng));
      sp.set("radius_km", String(radius));
    }
    return `/listings?${sp.toString()}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, cat, place, radius]);
  const { data, error, loading, reload } = useApi<Listing[]>(meta ? path : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <Card className="h-fit lg:sticky lg:top-24">
        <CardContent className="space-y-4 pt-5">
          <form onSubmit={(e) => { e.preventDefault(); setSubmitted((n) => n + 1); }}>
            <Field label="Search">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="fly ash, slag, Mandya…" />
              </div>
            </Field>
          </form>
          <Field label="Category">
            <Select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Max ₹/t"><Input type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} onBlur={() => setSubmitted((n) => n + 1)} /></Field>
            <Field label="Min tonnes"><Input type="number" min={0} value={minQty} onChange={(e) => setMinQty(e.target.value)} onBlur={() => setSubmitted((n) => n + 1)} /></Field>
          </div>
          <Field label="Distance from">
            <Select value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="">Anywhere</option>
              {meta?.places.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </Select>
          </Field>
          {place && (
            <div>
              <div className="mb-2 flex justify-between text-sm"><span className="font-medium">Within</span><span className="font-bold tabular">{radius} km</span></div>
              <Slider label="Radius" value={radius} min={10} max={400} step={10} onChange={setRadius} />
            </div>
          )}
          <Button className="w-full" variant="dark" onClick={() => setSubmitted((n) => n + 1)}>Apply filters</Button>
        </CardContent>
      </Card>
      <div>
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-ink-muted">{loading ? "Searching…" : `${data?.length ?? 0} listings`}{place ? ` · sorted by straight-line distance from ${place.name}` : ""}</p>
          <Button asChild variant="outline" size="sm"><Link href="/app/map"><Map /> View on map</Link></Button>
        </div>
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-60" />)}</div>
        ) : !data?.length ? (
          <EmptyState icon={PackageSearch} title="No listings match these filters" description="Try widening the radius, removing the price cap or searching a different material." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.map((l) => <ListingCard key={l.id} l={l} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function DiscoverInner() {
  const { user } = useAuth();
  const params = useSearchParams();
  const { data: categories } = useApi<Category[]>("/categories");
  const isBuyer = user?.role === "buyer";
  const [tab, setTab] = useState(params.get("tab") ?? (isBuyer ? "requirement" : "browse"));
  useEffect(() => {
    const t = params.get("tab");
    if (t) setTab(t);
  }, [params]);

  return (
    <>
      <PageHeader
        eyebrow="Material discovery"
        title="Find materials"
        description="Post a requirement to run AI-assisted matching, or browse every active by-product listing."
      />
      <Tabs value={isBuyer ? tab : "browse"} onValueChange={setTab}>
        <TabsList className="mb-6">
          {isBuyer && <TabsTrigger value="requirement"><ClipboardList /> Post a requirement</TabsTrigger>}
          <TabsTrigger value="browse"><PackageSearch /> Browse listings</TabsTrigger>
        </TabsList>
        {isBuyer && <TabsContent value="requirement"><RequirementForm categories={categories ?? []} /></TabsContent>}
        <TabsContent value="browse"><Browse categories={categories ?? []} /></TabsContent>
      </Tabs>
    </>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense>
      <DiscoverInner />
    </Suspense>
  );
}

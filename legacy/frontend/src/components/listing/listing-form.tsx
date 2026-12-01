"use client";

import { FileUp, Info, Paperclip, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { LocationPicker, type LocationValue } from "@/components/location-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/states";
import { api, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import type { Category, Listing } from "@/lib/types";

const STATES = ["Fine powder", "Granular", "Lumps / aggregate", "Fibrous", "Loose bulk solid", "Sludge / slurry", "Wet powder", "Solid pieces", "Thermal energy", "Liquid"];

function str(v: unknown) {
  return v == null ? "" : String(v);
}

export function ListingForm({ initial }: { initial?: Listing }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: categories } = useApi<Category[]>("/categories");
  const spec = (k: string) => (initial?.specifications[k] ? str(initial.specifications[k].value) : "");
  const [f, setF] = useState({
    name: initial?.name ?? "",
    category_slug: initial?.category.slug ?? "",
    source_industry: initial?.source_industry ?? "",
    quantity_tonnes: str(initial?.quantity_tonnes),
    price_per_tonne: str(initial?.price_per_tonne),
    facility_name: initial?.facility.name ?? "",
    description: initial?.description ?? "",
    physical_state: initial?.physical_state ?? "",
    moisture_pct: spec("moisture_pct"),
    purity_pct: spec("purity_pct"),
    chemical_composition: spec("chemical_composition"),
    loi_pct: spec("loi_pct"),
    contact_name: initial?.contact?.name ?? user?.full_name ?? "",
    contact_email: initial?.contact?.email ?? user?.email ?? "",
    contact_phone: initial?.contact?.phone ?? user?.phone ?? "",
  });
  const [loc, setLoc] = useState<LocationValue>(
    initial
      ? { name: initial.facility.city, lat: initial.facility.latitude, lng: initial.facility.longitude }
      : { name: "Tumakuru, Karnataka", lat: 13.3409, lng: 77.101 },
  );
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const n = (v: string) => (v === "" ? null : Number(v));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loc.lat === "" || loc.lng === "") return setError("Latitude and longitude are required.");
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: f.name,
        category_slug: f.category_slug,
        source_industry: f.source_industry,
        quantity_tonnes: Number(f.quantity_tonnes),
        price_per_tonne: Number(f.price_per_tonne),
        facility_name: f.facility_name,
        location_name: loc.name || "Unnamed location",
        latitude: loc.lat,
        longitude: loc.lng,
        description: f.description,
        physical_state: f.physical_state,
        moisture_pct: n(f.moisture_pct),
        purity_pct: n(f.purity_pct),
        chemical_composition: f.chemical_composition,
        extra_specs: f.loi_pct ? { loi_pct: Number(f.loi_pct) } : {},
        contact_name: f.contact_name,
        contact_email: f.contact_email,
        contact_phone: f.contact_phone,
      };
      const saved = await api<Listing>(initial ? `/listings/${initial.id}` : "/listings", { method: initial ? "PUT" : "POST", json: body });
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`/api/listings/${saved.id}/documents`, { method: "POST", body: fd, headers: { Authorization: `Bearer ${getToken()}` } });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          toast.error(`Upload failed for ${file.name}: ${d.detail ?? res.status}`);
        }
      }
      toast.success(initial ? "Listing updated" : "Listing published", {
        description: saved.ai_normalized ? `Normalised as ${saved.ai_normalized.material_name} (${saved.ai_normalized.engine})` : undefined,
      });
      router.push(`/app/listings?highlight=${saved.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Material</CardTitle>
            <CardDescription>What is the by-product and how much is available?</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Material name" className="sm:col-span-2">
              <Input required minLength={2} value={f.name} onChange={set("name")} placeholder="Dry fly ash (ESP)" />
            </Field>
            <Field label="Material category">
              <Select required value={f.category_slug} onChange={set("category_slug")}>
                <option value="" disabled>Select category…</option>
                {categories?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Industry / source">
              <Input required minLength={2} value={f.source_industry} onChange={set("source_industry")} placeholder="Coal-fired thermal power" />
            </Field>
            <Field label="Available quantity (tonnes)">
              <Input type="number" min={0.01} step="any" required value={f.quantity_tonnes} onChange={set("quantity_tonnes")} />
            </Field>
            <Field label="Price per tonne (₹)" hint="Ex-works, excluding freight">
              <Input type="number" min={0} step="any" required value={f.price_per_tonne} onChange={set("price_per_tonne")} />
            </Field>
            <Field label="Material description" optional className="sm:col-span-2" hint="Describe it in your own words — it is normalised so buyers using different terms can still find it.">
              <Textarea value={f.description} onChange={set("description")} placeholder="Fine powder residue generated during coal combustion…" />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Technical specifications</CardTitle>
            <CardDescription>Leave blank anything you don&apos;t have measured data for. Blank fields are shown to buyers as missing — they are never estimated.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Physical state" optional>
              <Select value={f.physical_state} onChange={set("physical_state")}>
                <option value="">Not specified</option>
                {STATES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Moisture content (%)" optional>
              <Input type="number" min={0} max={100} step="any" value={f.moisture_pct} onChange={set("moisture_pct")} />
            </Field>
            <Field label="Purity (%)" optional>
              <Input type="number" min={0} max={100} step="any" value={f.purity_pct} onChange={set("purity_pct")} />
            </Field>
            <Field label="Loss on ignition (%)" optional>
              <Input type="number" min={0} max={100} step="any" value={f.loi_pct} onChange={set("loi_pct")} />
            </Field>
            <Field label="Chemical composition" optional className="sm:col-span-2">
              <Textarea className="min-h-20" value={f.chemical_composition} onChange={set("chemical_composition")} placeholder="e.g. SiO₂ 58%, Al₂O₃ 27%, Fe₂O₃ 5% (lab report ref. …)" />
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-[13px] font-medium">Supporting documents <span className="ml-1 text-xs font-normal text-ink-muted">Optional · PDF, images, spreadsheets, ≤ 10 MB</span></p>
              <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-paper px-4 py-6 text-sm text-ink-muted transition hover:border-emerald hover:text-emerald-600">
                <FileUp className="size-5" /> Choose lab reports or data sheets
              </button>
              <input ref={fileRef} type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.xls,.doc,.docx,.txt" onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
              {(files.length > 0 || (initial?.documents.length ?? 0) > 0) && (
                <ul className="mt-2 space-y-1 text-sm">
                  {initial?.documents.map((d) => <li key={d.id} className="flex items-center gap-2 text-ink-muted"><Paperclip className="size-3.5" />{d.name} <span className="text-xs">(uploaded)</span></li>)}
                  {files.map((file, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <Paperclip className="size-3.5 text-emerald-600" />{file.name}
                      <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-ink-muted hover:text-danger" aria-label="Remove file"><Trash2 className="size-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Facility & location</CardTitle>
            <CardDescription>Used for map discovery, radius search and road routing.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Facility name">
              <Input required minLength={2} value={f.facility_name} onChange={set("facility_name")} placeholder="Unit 2, Vasanthanarasapura" />
            </Field>
            <LocationPicker value={loc} onChange={setLoc} required />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Contact information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="Contact person" optional><Input value={f.contact_name} onChange={set("contact_name")} /></Field>
            <Field label="Email" optional><Input type="email" value={f.contact_email} onChange={set("contact_email")} /></Field>
            <Field label="Phone" optional><Input value={f.contact_phone} onChange={set("contact_phone")} /></Field>
          </CardContent>
        </Card>
        <Notice icon={Info}>On save, the description is normalised (LLM if configured, otherwise the rule-based engine) and your listing enters the technical review queue.</Notice>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" size="lg" className="flex-1" loading={busy}>{initial ? "Save changes" : "Publish listing"}</Button>
          <Button type="button" size="lg" variant="outline" onClick={() => router.back()}>Cancel</Button>
        </div>
      </div>
    </form>
  );
}

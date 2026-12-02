"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { NoLabReportBadge } from "@/components/badges";
import { CallbackButton } from "@/components/callback-button";
import { api } from "@/lib/api";
import { DICTIONARIES, LanguagePicker, useLang } from "@/lib/i18n";
import type { GeoPoint, SimpleMaterial, SupplierListing } from "@/lib/types";

const MapPicker = dynamic(() => import("@/components/map-picker").then((m) => m.MapPicker), {
  ssr: false,
  loading: () => <div className="h-72 w-full animate-pulse rounded-card border border-slate-300 bg-slate-100" />,
});

const MATERIALS: SimpleMaterial[] = ["rice_husk", "coconut_husk", "coffee_husk", "bagasse", "areca_husk", "other"];
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const big = "rounded-card border-2 px-4 py-4 text-lg font-medium";
const on = "border-brand-600 bg-brand-50 text-brand-900";
const off = "border-line text-slate-800 hover:border-slate-400";

/** Small producers: list a crop residue in a few taps, in English, Kannada or Hindi. No SDS needed. */
export default function SimpleListingPage() {
  const [lang, setLang] = useLang();
  const t = DICTIONARIES[lang];
  const [material, setMaterial] = useState<SimpleMaterial | null>(null);
  const [otherName, setOtherName] = useState("");
  const [tonnes, setTonnes] = useState("");
  const [months, setMonths] = useState<number[]>([]);
  const [pickup, setPickup] = useState<GeoPoint | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ listing: SupplierListing; photoError: string | null } | null>(null);

  const toggleMonth = (m: number) => setMonths(months.includes(m) ? months.filter((x) => x !== m) : [...months, m].sort((a, b) => a - b));

  function locate() {
    if (!navigator.geolocation) return setError(t.err_location);
    navigator.geolocation.getCurrentPosition(
      (p) => setPickup({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
      () => setError(t.err_location),
      { timeout: 10000 },
    );
  }

  function problem(): string | null {
    if (!material) return t.err_material;
    if (material === "other" && otherName.trim().length < 2) return t.err_name;
    if (!(Number(tonnes) > 0)) return t.err_tonnes;
    if (months.length === 0) return t.err_months;
    if (!pickup) return t.err_pickup;
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = problem();
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    let listing: SupplierListing;
    try {
      listing = await api<SupplierListing>("/listings/simple", {
        body: { material, other_name: material === "other" ? otherName.trim() : null, tonnes_per_month: tonnes.trim(), available_months: months, pickup },
      });
    } catch (err) {
      setBusy(false);
      return setError((err as Error).message);
    }
    let photoError: string | null = null;
    if (photo) {
      const form = new FormData();
      form.append("file", photo);
      try {
        listing = await api<SupplierListing>(`/listings/${listing.id}/photo`, { body: form, timeoutMs: 60000 });
      } catch (err) {
        photoError = (err as Error).message;
      }
    }
    setBusy(false);
    setSaved({ listing, photoError });
  }

  function reset() {
    setSaved(null);
    setMaterial(null);
    setOtherName("");
    setTonnes("");
    setMonths([]);
    setPhoto(null);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/supplier?tab=listings" className="text-sm font-medium text-brand-700 hover:underline">
          ← {t.back}
        </Link>
        <LanguagePicker lang={lang} onChange={setLang} label={t.language} />
      </div>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">{t.title}</h1>
      <p className="mt-1 text-slate-600">{t.subtitle}</p>
      <div className="mt-4">
        <CallbackButton variant="big" lang={lang} />
      </div>

      {saved ? (
        <div className="mt-6 space-y-4 rounded-card border-2 border-brand-700 p-5" role="status">
          <p className="text-lg font-medium text-brand-900">{t.saved}</p>
          <p className="text-slate-700">
            {saved.listing.material_name} · {Number(saved.listing.quantity_tonnes_per_month)} {t.tonnes_hint}
          </p>
          {saved.photoError && (
            <p className="text-sm text-hazard-700" role="alert">
              {t.photo_failed} {saved.photoError}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button onClick={reset} className={`${big} border-brand-600 text-brand-800`}>
              {t.add_another}
            </button>
            <Link href="/supplier?tab=listings" className={`${big} ${off}`}>
              {t.back}
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-8">
          <fieldset>
            <legend className="text-lg font-semibold text-slate-900">{t.step_material}</legend>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {MATERIALS.map((m) => (
                <button key={m} type="button" aria-pressed={material === m} onClick={() => setMaterial(m)} className={`${big} ${material === m ? on : off}`}>
                  {t[m]}
                </button>
              ))}
            </div>
            {material === "other" && (
              <input
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
                placeholder={t.other_name}
                aria-label={t.other_name}
                className="mt-3 w-full rounded-xl border border-slate-300 px-4 py-3 text-lg"
              />
            )}
          </fieldset>

          <fieldset>
            <legend className="text-lg font-semibold text-slate-900">{t.step_quantity}</legend>
            <label className="mt-3 flex items-center gap-3">
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={tonnes}
                onChange={(e) => setTonnes(e.target.value)}
                className="w-40 rounded-xl border border-slate-300 px-4 py-3 text-2xl"
                aria-label={t.tonnes_hint}
              />
              <span className="text-lg text-slate-700">{t.tonnes_hint}</span>
            </label>
          </fieldset>

          <fieldset>
            <legend className="text-lg font-semibold text-slate-900">{t.step_months}</legend>
            <button
              type="button"
              aria-pressed={months.length === 12}
              onClick={() => setMonths(months.length === 12 ? [] : ALL_MONTHS)}
              className={`mt-3 w-full ${big} ${months.length === 12 ? on : off}`}
            >
              {t.all_year}
            </button>
            <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
              {ALL_MONTHS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={months.includes(m)}
                  onClick={() => toggleMonth(m)}
                  className={`rounded-card border-2 py-3 text-base font-medium ${months.includes(m) ? on : off}`}
                >
                  {t.months[m - 1]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-lg font-semibold text-slate-900">{t.step_pickup}</legend>
            <p className="text-slate-600">{t.pickup_hint}</p>
            <button type="button" onClick={locate} className={`my-3 ${big} ${off}`}>
              📍 {t.use_my_location}
            </button>
            <MapPicker value={pickup} onChange={setPickup} />
          </fieldset>

          <fieldset>
            <legend className="text-lg font-semibold text-slate-900">{t.step_photo}</legend>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label={t.step_photo} onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="mt-3 block text-base" />
          </fieldset>

          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              {t.badge_note} <NoLabReportBadge />
            </p>
            {error && (
              <p className="text-base text-hazard-700" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="w-full rounded-full bg-brand-700 px-6 py-4 text-xl font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
              {busy ? t.saving : t.submit}
            </button>
            <Link href="/supplier/listings/new" className="block text-center text-sm text-brand-700 underline">
              {t.full_form}
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

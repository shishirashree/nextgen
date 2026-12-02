"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { homeFor, useAuth } from "@/lib/auth";
import type { GeoPoint } from "@/lib/types";

const MapPicker = dynamic(() => import("@/components/map-picker").then((m) => m.MapPicker), {
  ssr: false,
  loading: () => <div className="h-72 w-full animate-pulse rounded-card border border-slate-300 bg-slate-100" />,
});

type SignupChoice = "supplier" | "buyer" | "small";

const ROLES: { value: SignupChoice; title: string; text: string }[] = [
  { value: "supplier", title: "Supplier", text: "My plant produces a by-product (for example fly ash, slag, foundry sand)." },
  { value: "buyer", title: "Buyer", text: "I want to use a by-product as raw material." },
  {
    value: "small",
    title: "Small producer / farmer group",
    text: "We have crop residue such as rice husk, coconut husk or bagasse. Simple form, no lab report needed. (ಕನ್ನಡ / हिन्दी)",
  },
];

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2";

function SignupForm() {
  const { signup } = useAuth();
  const router = useRouter();
  const initialRole = useSearchParams().get("role");
  const [role, setRole] = useState<SignupChoice | null>(
    initialRole === "supplier" || initialRole === "buyer" || initialRole === "small" ? initialRole : null,
  );
  const [form, setForm] = useState({ email: "", password: "", company_name: "", industry: "", city: "", facility_address: "", phone: "" });
  const [location, setLocation] = useState<GeoPoint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const setCoord = (k: keyof GeoPoint) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value === "" ? NaN : Number(e.target.value);
    const next = { lat: location?.lat ?? NaN, lng: location?.lng ?? NaN, [k]: v };
    setLocation(Number.isFinite(next.lat) && Number.isFinite(next.lng) ? next : { ...next });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) return setError("Choose whether you are a supplier or a buyer.");
    if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) {
      return setError("Click the map to mark where your facility is.");
    }
    setBusy(true);
    setError(null);
    try {
      const small = role === "small";
      const me = await signup({
        ...form,
        industry: form.industry || undefined,
        phone: form.phone.trim() || undefined,
        role: small ? "supplier" : role,
        producer_scale: small ? "micro_rural" : "enterprise",
        location,
      });
      router.replace(small ? "/supplier/listings/simple" : homeFor(me.user.role));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
        <p className="mt-1 text-sm text-slate-600">This registers your company and its main facility.</p>
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-800">I am a…</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3" role="radiogroup">
          {ROLES.map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={role === r.value}
              onClick={() => setRole(r.value)}
              className={`flex flex-col items-start justify-start rounded-card border bg-white p-4 text-left ${role === r.value ? "border-brand-600 bg-brand-50" : "border-line hover:border-slate-400"}`}
            >
              <span className="block font-semibold text-slate-900">{r.title}</span>
              <span className="mt-1 block text-sm text-slate-600">{r.text}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4">
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Work email</span>
          <input type="email" required autoComplete="email" value={form.email} onChange={set("email")} className={input} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Password</span>
          <input type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={set("password")} className={input} />
          <span className="text-xs text-slate-500">At least 8 characters</span>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">{role === "small" ? "Group or farm name" : "Company name"}</span>
          <input required minLength={2} value={form.company_name} onChange={set("company_name")} className={input} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">
            Industry <span className="font-normal text-slate-500">(optional)</span>
          </span>
          <input value={form.industry} onChange={set("industry")} placeholder="e.g. Foundry, Cement, Brick making" className={input} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">
            Mobile number <span className="font-normal text-slate-500">(optional)</span>
          </span>
          <input type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} placeholder="98450 12345" className={input} />
          <span className="text-xs text-slate-500">For WhatsApp. Shared with the other company only after a quote is accepted.</span>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">City</span>
          <input required minLength={2} list="cities" value={form.city} onChange={set("city")} className={input} />
          <datalist id="cities">
            <option value="Mysuru" />
            <option value="Bengaluru" />
          </datalist>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">{role === "small" ? "Village / address" : "Facility address"}</span>
          <input required minLength={5} value={form.facility_address} onChange={set("facility_address")} placeholder="Plot no., industrial area" className={input} />
        </label>
      </div>

      <div>
        <p className="text-sm font-medium text-slate-800">Facility location</p>
        <p className="mb-2 text-sm text-slate-600">Search your address or click the map to place a pin on your facility. You can drag the pin to adjust it.</p>
        <MapPicker value={location && Number.isFinite(location.lat) && Number.isFinite(location.lng) ? location : null} onChange={setLocation} />
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="text-slate-700">Latitude</span>
            <input type="number" step="any" min={-90} max={90} value={location && Number.isFinite(location.lat) ? location.lat : ""} onChange={setCoord("lat")} className={input} />
          </label>
          <label className="block text-sm">
            <span className="text-slate-700">Longitude</span>
            <input type="number" step="any" min={-180} max={180} value={location && Number.isFinite(location.lng) ? location.lng : ""} onChange={setCoord("lng")} className={input} />
          </label>
        </div>
      </div>

      {error && <p className="text-sm text-hazard-700" role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60 sm:w-auto">
        {busy ? "Creating account…" : "Create account"}
      </button>
      <p className="text-sm text-slate-600">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-brand-700 underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

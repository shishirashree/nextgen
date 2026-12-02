"use client";

import Link from "next/link";
import { CallbackButton } from "@/components/callback-button";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { homeFor, useAuth } from "@/lib/auth";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await login(email, password);
      const home = homeFor(me.user.role);
      router.replace(next && (next.startsWith(home) || next.startsWith("/profile") || next.startsWith("/deals/")) ? next : home);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Log in</h1>
      <label className="block text-sm">
        <span className="font-medium text-slate-800">Email</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
      </label>
      <label className="block text-sm">
        <span className="font-medium text-slate-800">Password</span>
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
      </label>
      {error && <p className="text-sm text-hazard-700" role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60">
        {busy ? "Logging in…" : "Log in"}
      </button>
      <p className="text-sm text-slate-600">
        No account?{" "}
        <Link href="/signup" className="font-medium text-brand-700 underline">
          Sign up
        </Link>
      </p>
      <p className="text-sm text-slate-600">
        Need help getting started? <CallbackButton />
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

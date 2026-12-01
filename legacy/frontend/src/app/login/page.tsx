"use client";

import { ClipboardCheck, Factory, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/states";
import { useAuth } from "@/lib/auth";

const DEMOS = [
  { role: "buyer", email: "buyer@demo.symbiomatch.in", label: "Buyer", org: "Kunigal Eco Bricks", icon: ShoppingCart },
  { role: "supplier", email: "supplier@demo.symbiomatch.in", label: "Supplier", org: "Southern Industrial Resources", icon: Factory },
  { role: "reviewer", email: "reviewer@demo.symbiomatch.in", label: "Reviewer", org: "Technical Desk", icon: ClipboardCheck },
];
const DEMO_PASSWORD = "Demo@1234";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (e: string, p: string, key: string) => {
    setLoading(key);
    setError(null);
    try {
      const u = await login(e, p);
      toast.success(`Welcome back, ${u.full_name.split(" ")[0]}`);
      router.push(next && next.startsWith("/app") ? next : "/app");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      {params.get("expired") && <Notice tone="warn" className="mb-4">Your session expired. Please sign in again.</Notice>}
      <div className="mb-6">
        <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">Quick demo access</p>
        <div className="grid grid-cols-3 gap-2">
          {DEMOS.map((d) => (
            <button
              key={d.role}
              onClick={() => go(d.email, DEMO_PASSWORD, d.role)}
              disabled={!!loading}
              className={`group rounded-2xl border bg-white p-3 text-left transition hover:border-emerald hover:shadow-card disabled:opacity-60 ${params.get("role") === d.role ? "border-emerald ring-4 ring-emerald/10" : "border-line"}`}
            >
              <d.icon className="size-5 text-emerald-600" />
              <p className="mt-2 text-sm font-semibold">{loading === d.role ? "Signing in…" : d.label}</p>
              <p className="truncate text-[11px] text-ink-muted">{d.org}</p>
            </button>
          ))}
        </div>
      </div>
      <div className="relative my-6 text-center text-xs text-ink-muted">
        <span className="relative z-10 bg-paper px-3">or sign in with email</span>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
      </div>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          go(email, password, "form");
        }}
      >
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading === "form"}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-ink-muted">
        New to SymbioMatch?{" "}
        <Link href="/register" className="font-semibold text-emerald-600 hover:underline">Create an account</Link>
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout title="Sign in to SymbioMatch" subtitle="Use a demo account or your own credentials.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  );
}

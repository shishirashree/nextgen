"use client";

import { ClipboardCheck, Factory, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import type { Role } from "@/lib/types";

const ROLES: { value: Role; label: string; text: string; icon: typeof Factory }[] = [
  { value: "supplier", label: "Supplier", text: "I generate by-products", icon: Factory },
  { value: "buyer", label: "Buyer", text: "I source materials", icon: ShoppingCart },
  { value: "reviewer", label: "Reviewer", text: "I review technical data", icon: ClipboardCheck },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [role, setRole] = useState<Role>("buyer");
  const [form, setForm] = useState({ full_name: "", organization: "", email: "", password: "", phone: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await register({ ...form, phone: form.phone || undefined, role });
      toast.success("Account created");
      router.push("/app");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create your industrial profile" subtitle="Choose how you'll use SymbioMatch.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Role">
          {ROLES.map((r) => (
            <button
              type="button"
              role="radio"
              aria-checked={role === r.value}
              key={r.value}
              onClick={() => setRole(r.value)}
              className={cn(
                "rounded-2xl border bg-white p-3 text-left transition",
                role === r.value ? "border-emerald ring-4 ring-emerald/10" : "border-line hover:border-ink-muted/40",
              )}
            >
              <r.icon className={cn("size-5", role === r.value ? "text-emerald-600" : "text-ink-muted")} />
              <p className="mt-2 text-sm font-semibold">{r.label}</p>
              <p className="text-[11px] leading-tight text-ink-muted">{r.text}</p>
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><Input required minLength={2} value={form.full_name} onChange={set("full_name")} /></Field>
          <Field label="Organisation"><Input required minLength={2} value={form.organization} onChange={set("organization")} /></Field>
        </div>
        <Field label="Work email"><Input type="email" required value={form.email} onChange={set("email")} autoComplete="email" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" hint="At least 8 characters"><Input type="password" required minLength={8} value={form.password} onChange={set("password")} autoComplete="new-password" /></Field>
          <Field label="Phone" optional><Input value={form.phone} onChange={set("phone")} /></Field>
        </div>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>Create account</Button>
      </form>
      <p className="mt-6 text-center text-sm text-ink-muted">
        Already registered? <Link href="/login" className="font-semibold text-emerald-600 hover:underline">Sign in</Link>
      </p>
    </AuthLayout>
  );
}

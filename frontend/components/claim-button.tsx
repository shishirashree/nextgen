"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Claim an unclaimed public profile (suppliers only). Logged-out visitors are sent to log in first. */
export function ClaimButton({ companyId, returnTo }: { companyId: number; returnTo: string }) {
  const { me, refresh } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const style = "rounded-full border border-brand-600 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60";

  if (!me) {
    return (
      <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className={style}>
        Claim this profile
      </Link>
    );
  }
  if (me.user.role !== "supplier") {
    return <p className="text-xs text-slate-500">Only supplier accounts can claim a company profile.</p>;
  }

  const claim = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/profiles/${companyId}/claim`, { method: "POST" });
      await refresh();
      router.push("/supplier");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="text-right">
      <button onClick={claim} disabled={busy} className={style}>
        {busy ? "Claiming…" : "Claim this profile"}
      </button>
      {error && (
        <p className="mt-1 max-w-xs text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { Loading } from "./states";

/** Client-side routing guard. The backend enforces roles independently (403 for the wrong role). */
export function RoleGuard({ role, children }: { role: Role | Role[]; children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();
  const allowed = Array.isArray(role) ? role : [role];
  const ok = !!me && allowed.includes(me.user.role);

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    else if (!ok) router.replace(homeFor(me.user.role));
  }, [loading, me, ok, router]);

  if (loading || !ok) return <Loading />;
  return <>{children}</>;
}

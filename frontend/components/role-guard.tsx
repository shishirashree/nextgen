"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { Loading } from "./states";

/** Client-side routing guard. The backend enforces roles independently (403 for the wrong role). */
export function RoleGuard({ role, children }: { role: Role; children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    else if (me.user.role !== role) router.replace(homeFor(me.user.role));
  }, [loading, me, role, router]);

  if (loading || !me || me.user.role !== role) return <Loading />;
  return <>{children}</>;
}

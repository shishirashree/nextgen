import { AppShell } from "@/components/app-shell";
import { RoleGuard } from "@/components/role-guard";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="admin">
      <AppShell>{children}</AppShell>
    </RoleGuard>
  );
}

import { AppShell } from "@/components/app-shell";
import { RoleGuard } from "@/components/role-guard";

export default function SupplierLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role="supplier">
      <AppShell>{children}</AppShell>
    </RoleGuard>
  );
}

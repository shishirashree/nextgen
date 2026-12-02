import { AppShell } from "@/components/app-shell";
import { RoleGuard } from "@/components/role-guard";

export default function DealsLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role={["buyer", "supplier"]}>
      <AppShell>{children}</AppShell>
    </RoleGuard>
  );
}

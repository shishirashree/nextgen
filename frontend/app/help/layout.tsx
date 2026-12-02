import { AppShell } from "@/components/app-shell";
import { RoleGuard } from "@/components/role-guard";

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard role={["supplier", "buyer"]}>
      <AppShell>{children}</AppShell>
    </RoleGuard>
  );
}

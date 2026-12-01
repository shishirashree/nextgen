import { RoleGuard } from "@/components/role-guard";

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard role={["supplier", "buyer"]}>{children}</RoleGuard>;
}

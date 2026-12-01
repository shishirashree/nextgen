import { RoleGuard } from "@/components/role-guard";

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard role="buyer">{children}</RoleGuard>;
}

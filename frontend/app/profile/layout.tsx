import { AppShell } from "@/components/app-shell";

/** Public company profiles: the workspace shell when logged in, a simple top bar otherwise. */
export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

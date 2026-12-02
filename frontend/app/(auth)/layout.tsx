import { Recycle } from "lucide-react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-3xl px-4 py-5">
        <Link href="/" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white">
            <Recycle aria-hidden className="h-5 w-5" />
          </span>
          SymbioMatch
        </Link>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <div className="rounded-card border border-slate-200 bg-white p-6 shadow-soft md:p-8">{children}</div>
      </main>
    </div>
  );
}

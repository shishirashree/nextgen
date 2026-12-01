import Link from "next/link";
import { Logo } from "@/components/logo";

export function AuthLayout({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-forest p-10 text-white lg:flex">
        <Link href="/"><Logo light /></Link>
        <div className="relative z-10 max-w-md">
          <h2 className="text-3xl font-bold leading-tight">Find the right industrial resource.</h2>
          <p className="mt-3 text-white/70">Discover nearby opportunities. Compare the true estimated sourcing cost.</p>
          <div className="mt-10 space-y-3">
            {[
              ["AI-assisted matching", "Explainable scores, missing data flagged"],
              ["OSRM road routing", "Real road distance & travel time"],
              ["Delivered-cost comparison", "Material + freight, side by side"],
            ].map(([a, b]) => (
              <div key={a} className="flex items-center gap-3 rounded-2xl bg-white/5 p-3.5">
                <span className="size-2 rounded-full bg-emerald" />
                <div>
                  <p className="text-sm font-semibold">{a}</p>
                  <p className="text-xs text-white/60">{b}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative z-10 text-xs text-white/40">Prototype · demo data is illustrative</p>
        <svg className="absolute -bottom-24 -right-24 size-[420px] opacity-[0.07]" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="2 3" />
          <circle cx="50" cy="50" r="32" fill="none" stroke="#16A36A" strokeWidth="1.2" />
          <circle cx="50" cy="50" r="18" fill="none" stroke="#fff" strokeWidth="1.2" />
        </svg>
      </div>
      <div className="flex items-center justify-center bg-paper px-4 py-12">
        <div className="w-full max-w-md animate-fade-up">
          <Link href="/" className="mb-8 inline-block lg:hidden"><Logo /></Link>
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

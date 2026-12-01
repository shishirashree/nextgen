import {
  ArrowRight,
  BadgeIndianRupee,
  Building2,
  ClipboardList,
  Factory,
  Leaf,
  MapPinned,
  Recycle,
  Route,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { HeroIllustration } from "@/components/hero-illustration";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const STEPS = [
  { icon: Factory, title: "List industrial by-products", text: "Suppliers publish fly ash, slag, biomass, foundry sand and more — with quantities, prices, location and whatever specifications they have." },
  { icon: ClipboardList, title: "Enter material requirements", text: "Buyers describe the material, quantity, budget, location, radius and the specifications that matter for their application." },
  { icon: Sparkles, title: "Discover potential matches", text: "AI-assisted normalisation reads differently worded descriptions; deterministic filters and an explainable score rank the results." },
  { icon: Route, title: "Compare routes & delivered costs", text: "Real road distance and travel time from OSRM, combined with a freight assumption you control, reveal the true estimated sourcing cost." },
  { icon: Send, title: "Connect with industries", text: "Request a quotation from the most promising supplier and track the conversation from pending to completed." },
];

const FEATURES = [
  { icon: Sparkles, title: "AI-assisted matching", text: "Hybrid engine: LLM normalisation + rule filters + weighted, explainable scoring. Missing data is flagged, never assumed." },
  { icon: MapPinned, title: "Geographic discovery", text: "Interactive MapLibre + OpenStreetMap map with PostGIS radius search across industrial facilities." },
  { icon: Truck, title: "Road-route awareness", text: "OSRM road distance and duration with the route drawn on the map. No straight-line shortcuts." },
  { icon: BadgeIndianRupee, title: "Delivered-cost estimation", text: "Material price + freight per tonne, recalculated live as you change the freight assumption." },
  { icon: ShieldCheck, title: "Technical review", text: "Reviewers flag missing information and recommend lab verification. The platform never certifies safety or compliance." },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-paper">
      {/* nav */}
      <header className="sticky top-0 z-30 border-b border-line/60 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm font-medium text-ink-muted md:flex">
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#features" className="hover:text-ink">Platform</a>
            <a href="#value" className="hover:text-ink">Why symbiosis</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm" variant="dark">
              <Link href="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-20">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald/25 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-600">
              <Recycle className="size-3.5" /> Industrial symbiosis, made discoverable
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] text-forest sm:text-5xl lg:text-[58px]">
              Turning Industrial By-products Into Valuable Resources.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
              Discover industrial by-products, connect with potential buyers and suppliers, and make smarter sourcing decisions
              through AI-assisted matching and cost-aware discovery.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/login?next=/app/discover">
                  Explore Materials <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/login?next=/app/listings/new&role=supplier">List Your By-products</Link>
              </Button>
            </div>
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6 text-sm">
              {[
                ["Find", "the right industrial resource"],
                ["Discover", "nearby opportunities"],
                ["Compare", "the true estimated sourcing cost"],
              ].map(([a, b]) => (
                <div key={a}>
                  <p className="font-display font-bold text-forest">{a}</p>
                  <p className="text-ink-muted">{b}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="relative animate-fade-up [animation-delay:120ms]">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* stats */}
      <section className="border-y border-line/70 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
            {[
              ["120+", "Sample Material Listings"],
              ["45+", "Sample Industrial Facilities"],
              ["80+", "Potential Matches"],
              ["12", "Material Categories"],
            ].map(([v, l]) => (
              <div key={l}>
                <p className="font-display text-3xl font-extrabold text-forest sm:text-4xl">{v}</p>
                <p className="mt-1 text-sm text-ink-muted">{l}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-ink-muted">
            Illustrative demo metrics describing the intended scale of a pilot — not real-world claims. The running prototype
            ships with a smaller, clearly labelled demo dataset for the Tumakuru–Bengaluru–Mandya–Mysuru region.
          </p>
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">How it works</p>
          <h2 className="mt-2 text-3xl font-bold text-forest sm:text-4xl">From waste stream to sourcing decision in five steps</h2>
        </div>
        <ol className="mt-12 grid gap-4 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-2xl border border-line/70 bg-white p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-forest text-emerald">
                  <s.icon className="size-5" />
                </span>
                <span className="font-display text-3xl font-extrabold text-mist">0{i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold text-ink">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* features + example */}
      <section id="features" className="bg-forest text-white">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald">The platform</p>
            <h2 className="mt-2 text-3xl font-bold sm:text-4xl">Not a marketplace. A sourcing decision engine.</h2>
            <p className="mt-4 max-w-lg text-white/70">
              Who has the material I need? Does it potentially meet my requirements? Where is it, what will freight cost, and
              which supplier is the most economical once delivered?
            </p>
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <div key={f.title} className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-emerald">
                    <f.icon className="size-[18px]" />
                  </span>
                  <div>
                    <h3 className="font-semibold">{f.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-white/65">{f.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white p-6 text-ink shadow-pop sm:p-8">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Why delivered cost matters</h3>
              <span className="rounded-full bg-mist px-2.5 py-1 text-[11px] font-medium text-ink-muted">Worked example</span>
            </div>
            <p className="mt-1 text-sm text-ink-muted">Freight assumption: ₹5 per tonne per km</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {[
                { n: "Supplier A", p: 500, d: 200, win: false },
                { n: "Supplier B", p: 700, d: 50, win: true },
              ].map((s) => (
                <div key={s.n} className={`rounded-2xl border p-5 ${s.win ? "border-emerald bg-emerald-50/60 ring-4 ring-emerald/10" : "border-line"}`}>
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">{s.n}</p>
                    {s.win && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald px-2 py-0.5 text-[11px] font-semibold text-white">
                        <TrendingDown className="size-3" /> Lowest
                      </span>
                    )}
                  </div>
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-ink-muted">Material price</dt><dd className="tabular">₹{s.p}/t</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-muted">Road distance</dt><dd className="tabular">{s.d} km</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-muted">Freight</dt><dd className="tabular">₹{(s.d * 5).toLocaleString("en-IN")}/t</dd></div>
                    <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Delivered</dt><dd className="tabular">₹{(s.p + s.d * 5).toLocaleString("en-IN")}/t</dd></div>
                  </dl>
                </div>
              ))}
            </div>
            <p className="mt-5 text-sm text-ink-muted">
              The cheaper material is not the cheaper option. Supplier B is the lower estimated delivered cost by{" "}
              <span className="font-semibold text-ink">₹550 per tonne</span>.
            </p>
          </div>
        </div>
      </section>

      {/* value */}
      <section id="value" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">Industrial symbiosis</p>
            <h2 className="mt-2 text-3xl font-bold text-forest sm:text-4xl">One plant&apos;s residue, another plant&apos;s raw material</h2>
            <p className="mt-4 text-ink-muted">
              Industrial symbiosis links facilities so that by-products, energy and water flow to where they create value. The
              barrier is rarely the chemistry — it is discovery, trust in specifications, and logistics cost.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { icon: Leaf, t: "Less landfill & ponding", d: "Diverting fly ash, slag and foundry sand from disposal reduces land use and leachate risk." },
              { icon: Factory, t: "Lower virgin extraction", d: "Substituting clay, limestone, sand or aggregates with suitable by-products conserves natural resources." },
              { icon: BadgeIndianRupee, t: "New revenue, lower costs", d: "Generators earn from residues instead of paying for disposal; buyers can source below virgin-material cost." },
              { icon: Building2, t: "Regional resilience", d: "Short, local supply loops between neighbouring industries reduce transport emissions and supply risk." },
            ].map((v) => (
              <div key={v.t} className="rounded-2xl border border-line/70 bg-white p-5 shadow-card">
                <v.icon className="size-5 text-emerald-600" />
                <h3 className="mt-3 font-semibold">{v.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{v.d}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-8 rounded-2xl border border-line bg-mist/50 p-5 text-sm text-ink-muted">
          <span className="font-semibold text-ink">Important:</span> SymbioMatch produces preliminary, decision-support
          recommendations. It does not certify chemical compatibility, safety or regulatory compliance. Buyers and suppliers must
          verify materials through appropriate testing and approvals.
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-forest px-8 py-10 text-white sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Find the right industrial resource.</h2>
            <p className="mt-2 text-white/70">Discover nearby opportunities. Compare the true estimated sourcing cost.</p>
          </div>
          <div className="flex gap-3">
            <Button asChild size="lg">
              <Link href="/login">Try the demo</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10">
              <Link href="/register">Create account</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-line/70 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo />
          <p>Prototype. Map data © OpenStreetMap contributors · Routing by OSRM. All company data shown is illustrative.</p>
        </div>
      </footer>
    </div>
  );
}

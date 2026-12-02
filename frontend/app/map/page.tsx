"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { STAGE_COLORS } from "@/components/flow-map";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { homeFor, useAuth } from "@/lib/auth";
import type { FlowStage, FlowsResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const FlowMap = dynamic(() => import("@/components/flow-map").then((m) => m.FlowMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-96 animate-pulse rounded-card border border-line bg-slate-100" />,
});

const STAGES: { id: FlowStage; label: string }[] = [
  { id: "discussion", label: "In discussion" },
  { id: "agreed", label: "Agreed" },
  { id: "delivered", label: "Delivered" },
];

function tonnes(v: string): string {
  return `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 3 })} t`;
}

export default function SymbiosisMapPage() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<FlowsResult>("/symbiosis-map");
  const [activeId, setActiveId] = useState<number | null>(null);

  return (
    <div className="mx-auto max-w-7xl">
      {me && (
        <Link href={homeFor(me.user.role)} className="text-sm font-medium text-brand-700 hover:underline">
          ← Back to dashboard
        </Link>
      )}
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Symbiosis map</h1>
      <p className="mt-1 text-sm text-slate-600">
        Your company&apos;s real enquiries and deals as material flows from supplier to buyer. Other companies&apos; deals are never shown.
      </p>
      {loading && <Loading label="Loading your flows…" />}
      {error && (
        <div className="mt-4">
          <ErrorMessage message={error} onRetry={reload} />
        </div>
      )}
      {data && (
        <>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            {STAGES.map((s) => (
              <div key={s.id} className="rounded-card border border-line p-4 bg-white">
                <dt className="flex items-center gap-2 text-sm text-slate-600">
                  <span className="h-2.5 w-6 rounded" style={{ background: STAGE_COLORS[s.id] }} aria-hidden />
                  Tonnes {s.label.toLowerCase()}
                </dt>
                <dd className="mt-1 text-2xl font-semibold text-slate-900">{tonnes(data.totals[s.id])}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            Tonnes come from the deal summary, or else the latest quote.
            {data.totals.without_quantity > 0 && ` ${data.totals.without_quantity} enquiries have no quote yet and are not counted.`}
            {data.hidden_without_location > 0 && ` ${data.hidden_without_location} flows are not drawn because a facility has no map location.`}
          </p>
          {data.flows.length === 0 ? (
            <div className="mt-4">
              <Empty title="No flows yet">Once you request or receive a quote, the flow appears here.</Empty>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <ul className="space-y-2">
                {data.flows.map((f) => (
                  <li key={f.enquiry_id}>
                    <button
                      onClick={() => setActiveId(f.enquiry_id)}
                      className={`w-full rounded-card border bg-white p-3 text-left text-sm ${activeId === f.enquiry_id ? "border-brand-600 ring-1 ring-brand-700" : "border-line hover:border-slate-400"}`}
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-900">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: STAGE_COLORS[f.stage] }} aria-hidden />
                        {f.material_name}
                        <span className="font-normal text-slate-500">· {STAGES.find((s) => s.id === f.stage)?.label}</span>
                      </span>
                      <span className="block text-slate-600">
                        {f.supplier_name} → {f.buyer_name}
                      </span>
                      <span className="block text-slate-500">
                        {f.tonnes === null ? "Quantity: no quote yet" : `${tonnes(f.tonnes)} (${f.tonnes_basis === "deal" ? "deal summary" : "latest quote"})`}
                      </span>
                    </button>
                    <Link href={`/deals/${f.enquiry_id}`} className="ml-3 text-xs text-brand-700 underline">
                      Open deal room
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
                <FlowMap flows={data.flows} activeId={activeId} onPick={setActiveId} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

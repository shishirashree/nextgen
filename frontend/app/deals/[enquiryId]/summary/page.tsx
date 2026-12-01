"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { DealStatusBadge } from "@/components/deal-status";
import { TermsTable } from "@/components/deal-panel";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { dateOnly, dateTime } from "@/lib/format";
import type { EnquiryDetail, PartyCompany } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function Party({ role, company, emails, accepted }: { role: string; company: PartyCompany; emails: string[] | null; accepted: boolean }) {
  return (
    <div className="text-sm">
      <p className="text-xs uppercase tracking-wide text-gray-500">{role}</p>
      <p className="font-semibold text-gray-900">{company.name}</p>
      <p className="text-gray-600">{company.city ?? "City not provided"}</p>
      {emails?.map((e) => <p key={e} className="text-gray-700">{e}</p>)}
      <p className={`mt-1 ${accepted ? "text-emerald-700" : "text-gray-500"}`}>{accepted ? "✓ Accepted these terms" : "Not accepted yet"}</p>
    </div>
  );
}

export default function DealSummaryPage() {
  const { enquiryId } = useParams<{ enquiryId: string }>();
  const { data: d, error, loading, reload } = useApi<EnquiryDetail>(`/enquiries/${enquiryId}`);

  return (
    <main className="mx-auto max-w-3xl px-6 py-8 print:max-w-none print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/deals/${enquiryId}`} className="text-sm text-emerald-700 underline">
          ← Back to deal room
        </Link>
        {d?.deal && (
          <button onClick={() => window.print()} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Download PDF
          </button>
        )}
      </div>
      {loading && !d && <Loading label="Loading deal summary…" />}
      {error && <ErrorMessage message={error} onRetry={reload} />}
      {d && !d.deal && (
        <div className="mt-6">
          <Empty title="No deal summary yet">Create it in the deal room once a quote is accepted.</Empty>
        </div>
      )}
      {d?.deal && (
        <article className="mt-6 space-y-6 print:mt-0">
          <header className="border-b border-gray-200 pb-4">
            <p className="text-sm font-semibold text-emerald-700">SymbioMatch</p>
            <h1 className="mt-1 text-2xl font-semibold text-gray-900">Deal summary / Letter of Intent — not a legal contract.</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
              <DealStatusBadge status={d.deal.status} />
              <span>Created {dateOnly(d.deal.created_at)}</span>
              {d.deal.agreed_at && <span>· Terms agreed {dateTime(d.deal.agreed_at)}</span>}
              {d.deal.delivered_at && <span>· Delivered {dateTime(d.deal.delivered_at)}</span>}
            </div>
          </header>

          <section className="grid gap-6 sm:grid-cols-2">
            <Party role="Buyer" company={d.buyer} emails={d.contacts?.buyer_emails ?? null} accepted={d.deal.buyer_accepted} />
            <Party role="Supplier" company={d.supplier} emails={d.contacts?.supplier_emails ?? null} accepted={d.deal.supplier_accepted} />
          </section>

          <section>
            <h2 className="mb-2 font-semibold text-gray-900">Terms</h2>
            <TermsTable deal={d.deal} />
            {d.is_hazardous && (
              <p className="mt-3 text-sm text-amber-900">
                Requires SPCB-authorised receiver. Buyer&apos;s company is {d.buyer.spcb_authorised ? "" : "not "}marked as SPCB-authorised on SymbioMatch.
              </p>
            )}
          </section>

          <footer className="space-y-1 border-t border-gray-200 pt-4 text-xs text-gray-500">
            <p>This summary records what the two companies discussed on SymbioMatch. It is not a legal contract and SymbioMatch does not guarantee the deal.</p>
            <p>Potential match — companies must verify technical suitability.</p>
            <p>The platform fee is an assumption set by SymbioMatch ({Number(d.deal.platform_fee_percent)}% of deal value).</p>
          </footer>
        </article>
      )}
    </main>
  );
}

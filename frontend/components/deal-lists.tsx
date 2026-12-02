"use client";

import Link from "next/link";
import { DealStatusBadge, EnquiryStatusBadge } from "@/components/deal-status";
import { Empty, ErrorMessage, Loading } from "@/components/states";
import { dateTime, rupees } from "@/lib/format";
import type { DealSummaryItem, EnquirySummary } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function EnquiryList({ emptyText }: { emptyText: string }) {
  const { data, error, loading, reload } = useApi<EnquirySummary[]>("/enquiries");
  if (loading) return <Loading label="Loading enquiries…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load enquiries."} onRetry={reload} />;
  if (data.length === 0) return <Empty title="No enquiries yet">{emptyText}</Empty>;
  return (
    <ul className="divide-y divide-slate-100 rounded-card border border-slate-200 bg-white">
      {data.map((e) => (
        <li key={e.id}>
          <Link href={`/deals/${e.id}`} className="flex items-start justify-between gap-4 p-4 hover:bg-slate-50">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{e.other_company}</span>
                <span className="text-sm text-slate-500">· {e.material_name}</span>
                <EnquiryStatusBadge status={e.status} />
              </div>
              <p className="mt-0.5 truncate text-sm text-slate-600">{e.last_message ?? "No messages yet"}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs text-slate-500">{dateTime(e.last_message_at ?? e.created_at)}</p>
              {e.unread_count > 0 && (
                <span className="mt-1 inline-block rounded-full bg-brand-600 px-2 py-0.5 text-xs font-medium text-white">
                  {e.unread_count} unread
                </span>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DealList({ emptyText }: { emptyText: string }) {
  const { data, error, loading, reload } = useApi<DealSummaryItem[]>("/deals");
  if (loading) return <Loading label="Loading deals…" />;
  if (error || !data) return <ErrorMessage message={error ?? "Could not load deals."} onRetry={reload} />;
  if (data.length === 0) return <Empty title="No deals yet">{emptyText}</Empty>;
  return (
    <div className="overflow-x-auto rounded-card border border-slate-200 bg-white">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-slate-200 text-slate-500">
          <tr>
            <th className="px-4 py-2 font-normal">Company</th>
            <th className="px-4 py-2 font-normal">Material</th>
            <th className="px-4 py-2 font-normal">Deal value</th>
            <th className="px-4 py-2 font-normal">Platform fee (Assumption)</th>
            <th className="px-4 py-2 font-normal">Status</th>
            <th className="px-4 py-2 font-normal">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.map((d) => (
            <tr key={d.id}>
              <td className="px-4 py-2 font-medium text-slate-900">{d.other_company}</td>
              <td className="px-4 py-2 text-slate-700">{d.material_name}</td>
              <td className="px-4 py-2 text-slate-900">{rupees(d.deal_value)}</td>
              <td className="px-4 py-2 text-slate-700">{rupees(d.platform_fee)}</td>
              <td className="px-4 py-2">
                <DealStatusBadge status={d.status} />
              </td>
              <td className="px-4 py-2 text-right">
                <Link href={`/deals/${d.enquiry_id}`} className="font-medium text-brand-700 underline">
                  Open deal room
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

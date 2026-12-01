import type { ListingStatus } from "@/lib/types";

/** code.md §4.7: shown wherever a hazardous material appears. */
export function HazardBadge() {
  return <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Requires SPCB-authorised receiver</span>;
}

const STATUS: Record<ListingStatus, { label: string; style: string }> = {
  unclaimed_public: { label: "Public data — Unclaimed", style: "bg-gray-100 text-gray-600" },
  draft: { label: "Draft", style: "bg-gray-100 text-gray-700" },
  active: { label: "Active", style: "bg-emerald-100 text-emerald-800" },
  closed: { label: "Closed", style: "bg-gray-200 text-gray-600" },
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const s = STATUS[status];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${s.style}`}>{s.label}</span>;
}

/** Small producer listing without an SDS or test report. */
export function NoLabReportBadge() {
  return <span className="inline-block rounded bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">No lab report — sample test needed</span>;
}

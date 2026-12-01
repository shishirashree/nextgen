import type { DataSource } from "@/lib/types";

const LABELS: Record<DataSource["source_type"], string> = {
  BRSR: "BRSR",
  SDS: "SDS",
  EC_REPORT: "EC report",
  KSPCB: "KSPCB",
  COMPANY: "Company",
};

/** BRSR is filed per financial year; source_year is the year the FY ends (2025 → "2024-25"). */
export function sourceLabel(source: DataSource): string {
  const name = LABELS[source.source_type];
  const y = source.source_year;
  if (y === null) return name;
  return source.source_type === "BRSR" ? `${name} ${y - 1}-${String(y % 100).padStart(2, "0")}` : `${name} ${y}`;
}

export function SourceLink({ source }: { source: DataSource | null }) {
  if (!source) return <span className="text-xs text-gray-500">Source: Not provided</span>;
  return (
    <a href={source.source_url} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-700 underline">
      Source: {sourceLabel(source)}
    </a>
  );
}

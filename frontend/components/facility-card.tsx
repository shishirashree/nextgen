import { trustText } from "@/lib/format";
import type { Company, Facility } from "@/lib/types";

export function FacilityCard({ company, facility }: { company: Company; facility: Facility | null }) {
  return (
    <div className="rounded-card border border-slate-200 p-4 text-sm bg-white">
      <p className="font-medium text-slate-900">{company.name}</p>
      <p className="text-slate-600">
        {facility?.address ?? "Address: Not provided"} · {company.city ?? "City: Not provided"}
      </p>
      <p className="mt-1 text-slate-500">
        Location:{" "}
        {facility?.location ? `${facility.location.lat.toFixed(5)}, ${facility.location.lng.toFixed(5)}` : "Not provided"}
      </p>
      <p className="text-slate-500">Trust score: {trustText(company.trust_score)}</p>
    </div>
  );
}

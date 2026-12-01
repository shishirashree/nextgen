import { trustText } from "@/lib/format";
import type { Company, Facility } from "@/lib/types";

export function FacilityCard({ company, facility }: { company: Company; facility: Facility | null }) {
  return (
    <div className="rounded-md border border-gray-200 p-4 text-sm">
      <p className="font-medium text-gray-900">{company.name}</p>
      <p className="text-gray-600">
        {facility?.address ?? "Address: Not provided"} · {company.city ?? "City: Not provided"}
      </p>
      <p className="mt-1 text-gray-500">
        Location:{" "}
        {facility?.location ? `${facility.location.lat.toFixed(5)}, ${facility.location.lng.toFixed(5)}` : "Not provided"}
      </p>
      <p className="text-gray-500">Trust score: {trustText(company.trust_score)}</p>
    </div>
  );
}

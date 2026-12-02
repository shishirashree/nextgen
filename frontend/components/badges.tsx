import { Building2, FlaskConical, ShieldQuestion, TriangleAlert } from "lucide-react";
import type { ListingStatus } from "@/lib/types";
import { Chip } from "./ui";

/** code.md §4.7: shown wherever a hazardous material appears. */
export function HazardBadge() {
  return (
    <Chip tone="danger" icon={TriangleAlert}>
      Requires SPCB-authorised receiver
    </Chip>
  );
}

const STATUS: Record<ListingStatus, { label: string; tone: "neutral" | "brand" }> = {
  unclaimed_public: { label: "Public data — Unclaimed", tone: "neutral" },
  draft: { label: "Draft", tone: "neutral" },
  active: { label: "Active", tone: "brand" },
  closed: { label: "Closed", tone: "neutral" },
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const s = STATUS[status];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

/** Small producer listing without an SDS or test report. */
export function NoLabReportBadge() {
  return (
    <Chip tone="info" icon={FlaskConical}>
      No lab report — sample test needed
    </Chip>
  );
}

/** Company with an account vs. a public profile nobody has claimed. Deliberately not "Verified": nothing certifies a company. */
export function CompanyBadge({ claimed }: { claimed: boolean }) {
  return claimed ? (
    <Chip tone="brand" icon={Building2} title="This company has an account on SymbioMatch. It is not a certification.">
      On SymbioMatch
    </Chip>
  ) : (
    <Chip tone="neutral" icon={ShieldQuestion} title="Built from public records; the company has not joined yet.">
      Unclaimed
    </Chip>
  );
}

import { Chip, Stepper } from "@/components/ui";
import type { DealStatus, EnquiryStatus } from "@/lib/types";

export const STEPS: { status: EnquiryStatus; label: string }[] = [
  { status: "enquiry", label: "Enquiry" },
  { status: "quote", label: "Quote" },
  { status: "sample_test", label: "Sample test" },
  { status: "terms_agreed", label: "Terms agreed" },
  { status: "delivered", label: "Delivered" },
];

export const STATUS_LABEL: Record<EnquiryStatus, string> = {
  enquiry: "Enquiry",
  quote: "Quote accepted",
  sample_test: "Sample test",
  terms_agreed: "Terms agreed",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const DEAL_LABEL: Record<DealStatus, string> = {
  draft: "Terms being agreed",
  agreed: "Terms agreed",
  completed: "Delivered",
  cancelled: "Cancelled",
};

export function EnquiryStatusBadge({ status }: { status: EnquiryStatus }) {
  return <Chip tone={status === "delivered" ? "brand" : "neutral"}>{STATUS_LABEL[status]}</Chip>;
}

export function DealStatusBadge({ status }: { status: DealStatus }) {
  return <Chip tone={status === "completed" ? "brand" : "neutral"}>{DEAL_LABEL[status]}</Chip>;
}

/** Enquiry → Quote → Sample test → Terms agreed → Delivered, as a horizontal stepper. */
export function StatusBar({ status }: { status: EnquiryStatus }) {
  if (status === "cancelled") {
    return (
      <p className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700" role="status">
        This enquiry was cancelled.
      </p>
    );
  }
  return (
    <Stepper
      label="Deal progress"
      steps={STEPS.map((s) => s.label)}
      current={STEPS.findIndex((s) => s.status === status)}
      done={status === "delivered"}
    />
  );
}

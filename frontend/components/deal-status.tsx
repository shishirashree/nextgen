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
  const done = status === "delivered";
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${done ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-700"}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function DealStatusBadge({ status }: { status: DealStatus }) {
  return <span className="inline-block rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">{DEAL_LABEL[status]}</span>;
}

/** Enquiry → Quote → Sample test → Terms agreed → Delivered. */
export function StatusBar({ status }: { status: EnquiryStatus }) {
  const current = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="flex flex-wrap items-center gap-y-2 text-sm" aria-label="Deal progress">
      {STEPS.map((step, i) => {
        const done = i < current || status === "delivered";
        const here = i === current && status !== "delivered";
        return (
          <li key={step.status} className="flex items-center">
            <span
              aria-current={here ? "step" : undefined}
              className={`flex items-center gap-2 rounded-full px-3 py-1 ${
                here ? "bg-emerald-600 font-medium text-white" : done ? "bg-emerald-50 text-emerald-800" : "bg-gray-100 text-gray-500"
              }`}
            >
              <span aria-hidden>{done ? "✓" : i + 1}</span>
              {step.label}
            </span>
            {i < STEPS.length - 1 && <span aria-hidden className={`mx-1 h-px w-4 sm:w-6 ${i < current ? "bg-emerald-400" : "bg-gray-300"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

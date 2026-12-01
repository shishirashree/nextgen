import { CheckCircle2, CircleAlert, CircleHelp, Clock, FlaskConical, FileWarning, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { REVIEW_LABEL } from "@/lib/format";
import type { MatchLabel, RequestStatus, ReviewStatus } from "@/lib/types";

export function MatchLabelBadge({ label }: { label: MatchLabel }) {
  if (label === "Potential Match")
    return (
      <Badge tone="green">
        <CheckCircle2 /> Potential Match
      </Badge>
    );
  if (label === "Requires Technical Verification")
    return (
      <Badge tone="amber">
        <CircleAlert /> Requires Technical Verification
      </Badge>
    );
  return (
    <Badge tone="red">
      <CircleHelp /> Insufficient Information
    </Badge>
  );
}

export function ReviewBadge({ status }: { status: ReviewStatus }) {
  const map = {
    review_pending: { tone: "grey" as const, Icon: Clock },
    information_complete: { tone: "green" as const, Icon: CheckCircle2 },
    more_information_required: { tone: "amber" as const, Icon: FileWarning },
    lab_verification_recommended: { tone: "blue" as const, Icon: FlaskConical },
  }[status];
  return (
    <Badge tone={map.tone}>
      <map.Icon /> {REVIEW_LABEL[status]}
    </Badge>
  );
}

export function RequestBadge({ status }: { status: RequestStatus }) {
  const map = {
    pending: { tone: "amber" as const, Icon: Clock, text: "Pending" },
    accepted: { tone: "blue" as const, Icon: CheckCircle2, text: "Accepted" },
    rejected: { tone: "red" as const, Icon: XCircle, text: "Rejected" },
    completed: { tone: "green" as const, Icon: CheckCircle2, text: "Completed" },
  }[status];
  return (
    <Badge tone={map.tone}>
      <map.Icon /> {map.text}
    </Badge>
  );
}

export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const color = score >= 80 ? "#16A36A" : score >= 60 ? "#B7791F" : "#C2410C";
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#E9EFEB" strokeWidth="5" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ transition: "stroke-dashoffset 0.8s ease" }}
        />
      </svg>
      <span className="absolute font-display text-sm font-bold tabular">{Math.round(score)}</span>
    </div>
  );
}

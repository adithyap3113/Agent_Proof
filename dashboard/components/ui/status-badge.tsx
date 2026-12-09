import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from "lucide-react";
import { Badge, type BadgeProps } from "./badge";

export type EvalStatus =
  | "passed"
  | "failed"
  | "running"
  | "queued"
  | "flaky"
  | "regressed"
  | "improved";

const statusMap: Record<
  EvalStatus,
  { label: string; variant: BadgeProps["variant"]; icon: typeof CheckCircle2; spin?: boolean }
> = {
  passed: { label: "Passed", variant: "pass", icon: CheckCircle2 },
  failed: { label: "Failed", variant: "fail", icon: XCircle },
  running: { label: "Running", variant: "info", icon: Loader2, spin: true },
  queued: { label: "Queued", variant: "neutral", icon: Clock },
  flaky: { label: "Flaky", variant: "warn", icon: AlertTriangle },
  regressed: { label: "Regressed", variant: "fail", icon: ArrowDownRight },
  improved: { label: "Improved", variant: "pass", icon: ArrowUpRight },
};

export function StatusBadge({ status }: { status: EvalStatus }) {
  const cfg = statusMap[status];
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant}>
      <Icon
        aria-hidden="true"
        className={`h-3 w-3 ${cfg.spin ? "animate-spin" : ""}`}
      />
      <span>{cfg.label}</span>
    </Badge>
  );
}

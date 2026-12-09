import * as React from "react";
import { cn } from "../../lib/cn";
import { Card, CardContent } from "./card";

export function MetricCard({
  label,
  value,
  hint,
  delta,
  deltaTone = "neutral",
  icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  delta?: string;
  deltaTone?: "pass" | "fail" | "neutral";
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--fg-secondary)]">
            {label}
          </span>
          {icon && <span className="text-[var(--fg-muted)]">{icon}</span>}
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="text-2xl font-semibold tracking-tight text-[var(--fg-primary)]">
            {value}
          </span>
          {delta && (
            <span
              className={cn(
                "text-xs font-medium",
                deltaTone === "pass"
                  ? "text-[var(--pass-fg)]"
                  : deltaTone === "fail"
                    ? "text-[var(--fail-fg)]"
                    : "text-[var(--fg-muted)]",
              )}
            >
              {delta}
            </span>
          )}
        </div>
        {hint && (
          <p className="mt-1 text-xs text-[var(--fg-muted)] mb-0">{hint}</p>
        )}
      </CardContent>
    </Card>
  );
}

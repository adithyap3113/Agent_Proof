import * as React from "react";
import { cn } from "../../lib/cn";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "neutral" | "accent" | "pass" | "fail" | "warn" | "info";
}

const badgeVariants: Record<NonNullable<BadgeProps["variant"]>, string> = {
  neutral:
    "bg-[var(--bg-elevated)] text-[var(--fg-secondary)] border-[var(--border-default)]",
  accent:
    "bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/30",
  pass: "bg-[var(--pass-bg)] text-[var(--pass-fg)] border-[var(--pass-border)]",
  fail: "bg-[var(--fail-bg)] text-[var(--fail-fg)] border-[var(--fail-border)]",
  warn: "bg-[var(--warn-bg)] text-[var(--warn-fg)] border-[var(--warn-border)]",
  info: "bg-[var(--info-bg)] text-[var(--info-fg)] border-[var(--info-border)]",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

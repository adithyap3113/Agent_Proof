import * as React from "react";
import { cn } from "../../lib/cn";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg" | "icon";
}

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] border-transparent shadow-xs",
  secondary:
    "bg-[var(--bg-elevated)] text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] border-[var(--border-default)]",
  outline:
    "bg-transparent text-[var(--fg-primary)] hover:bg-[var(--bg-elevated)] border-[var(--border-strong)]",
  ghost:
    "bg-transparent text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] hover:bg-[var(--bg-elevated)] border-transparent",
  danger:
    "bg-[var(--fail-bg)] text-[var(--fail-fg)] hover:opacity-90 border-[var(--fail-border)]",
};

const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-8 px-2.5 text-xs rounded-[var(--radius-sm)]",
  md: "h-9 px-3.5 text-sm rounded-[var(--radius-md)]",
  lg: "h-10 px-4 text-sm rounded-[var(--radius-md)]",
  icon: "h-9 w-9 p-0 rounded-[var(--radius-md)]",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      data-ui="true"
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium border transition-colors duration-[var(--duration-fast)] cursor-pointer disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";

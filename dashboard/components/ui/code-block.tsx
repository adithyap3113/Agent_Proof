"use client";
import { Check, Copy } from "lucide-react";
import * as React from "react";
import { cn } from "../../lib/cn";

export function CodeBlock({
  code,
  language,
  className,
}: {
  code: string;
  language?: string;
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  return (
    <div
      className={cn(
        "relative rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)]",
        className,
      )}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-default)] px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">
          {language ?? "text"}
        </span>
        <button
          type="button"
          data-ui="true"
          onClick={onCopy}
          aria-label="Copy code"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--pass-fg)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="m-0 overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[var(--fg-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

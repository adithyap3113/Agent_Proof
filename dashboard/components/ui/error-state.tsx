import { AlertTriangle } from "lucide-react";
import * as React from "react";
import { Button } from "./button";

export function ErrorState({
  title = "Unable to load data",
  description = "Verify that the runner API is reachable and try again.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-[var(--fail-border)] bg-[var(--fail-bg)]/40 px-6 py-10 text-center"
    >
      <AlertTriangle
        className="mb-2.5 h-6 w-6 text-[var(--fail-fg)]"
        aria-hidden="true"
      />
      <h2 className="text-sm font-semibold text-[var(--fg-primary)] m-0">
        {title}
      </h2>
      <p className="mt-1 max-w-md text-xs text-[var(--fg-secondary)] mb-0">
        {description}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      )}
    </div>
  );
}

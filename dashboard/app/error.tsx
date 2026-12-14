"use client";
import { ErrorState } from "../components/ui";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid gap-2">
      <ErrorState
        title="Unable to load this view"
        description={
          error?.message || "Check the runner connection and the selected run IDs."
        }
        onRetry={reset}
      />
      {error?.digest && (
        <p className="text-center font-mono text-[11px] text-[var(--fg-muted)] m-0">
          Digest: {error.digest}
        </p>
      )}
    </div>
  );
}

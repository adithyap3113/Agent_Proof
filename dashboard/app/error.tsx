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
    <ErrorState
      title="Unable to load this view"
      description={
        error?.message || "Check the runner connection and the selected run IDs."
      }
      onRetry={reset}
    />
  );
}

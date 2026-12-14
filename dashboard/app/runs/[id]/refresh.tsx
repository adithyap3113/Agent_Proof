"use client";
import { Square } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Spinner,
  StatusBadge,
} from "../../../components/ui";

interface LiveCase {
  case_id: string;
  trial: number;
  passed: boolean;
  latency_ms: number;
}

export function Refresh({
  runId,
  demoMode = false,
}: {
  runId: number;
  demoMode?: boolean;
}) {
  const router = useRouter();
  const [completed, setCompleted] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [recent, setRecent] = React.useState<LiveCase[]>([]);
  const [cancelling, setCancelling] = React.useState(false);

  React.useEffect(() => {
    const es = new EventSource(`/api/runs/${runId}/events`);
    es.addEventListener("case_result", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          completed: number;
          total: number;
          result: LiveCase;
        };
        setCompleted(data.completed);
        setTotal(data.total);
        setRecent((prev) => [data.result, ...prev].slice(0, 8));
      } catch {
        // ignore malformed event
      }
    });
    es.addEventListener("done", () => {
      es.close();
      router.refresh();
    });
    es.onerror = () => {
      es.close();
      setTimeout(() => router.refresh(), 1200);
    };
    return () => es.close();
  }, [runId, router]);

  async function onCancel() {
    setCancelling(true);
    try {
      await fetch(`/api/runs/${runId}/cancel`, { method: "POST" });
      router.refresh();
    } finally {
      setCancelling(false);
    }
  }

  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  return (
    <Card role="status">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Spinner label="Running evaluation" />
          <CardTitle>
            Live progress {total > 0 ? `(${completed}/${total} · ${pct}%)` : "…"}
          </CardTitle>
        </div>
        <Button
          variant="danger"
          size="sm"
          disabled={demoMode || cancelling}
          title={demoMode ? "Disabled in the read-only demo" : undefined}
          onClick={onCancel}
        >
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{cancelling ? "Cancelling…" : "Cancel run"}</span>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3 p-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full bg-[var(--accent-solid)] transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
        {recent.length > 0 && (
          <div className="grid gap-1.5 text-xs">
            {recent.map((r, i) => (
              <div
                key={`${r.case_id}-${r.trial}-${i}`}
                className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-1.5"
              >
                <span className="font-mono">
                  {r.case_id} (trial {r.trial})
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[var(--fg-muted)]">
                    {r.latency_ms.toFixed(1)} ms
                  </span>
                  <StatusBadge status={r.passed ? "passed" : "failed"} />
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

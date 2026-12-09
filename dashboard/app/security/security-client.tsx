"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import * as React from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  Skeleton,
  StatusBadge,
} from "../../components/ui";
import type { CategoryStat } from "./security-chart";

export type { CategoryStat };

const SecurityChart = dynamic(
  () => import("./security-chart").then((m) => m.SecurityChart),
  { ssr: false, loading: () => <Skeleton className="h-60 w-full" /> },
);

export interface FailedAttack {
  runId: number;
  suiteName: string;
  caseId: string;
  title?: string | null;
  description?: string | null;
  category: string;
  injectedText: string;
  whatWentWrong: string;
  suggestedFix: string;
}

export function SecurityClient({
  categoryStats,
  failedAttacks,
}: {
  categoryStats: CategoryStat[];
  failedAttacks: FailedAttack[];
}) {
  const [showAll, setShowAll] = React.useState(false);
  const [chartVisible, setChartVisible] = React.useState(false);
  const chartHostRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const el = chartHostRef.current;
    if (!el || chartVisible) return;
    if (typeof IntersectionObserver === "undefined") {
      setChartVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setChartVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [chartVisible]);

  const visibleAttacks = showAll ? failedAttacks : failedAttacks.slice(0, 6);

  return (
    <div className="grid gap-6">
      {categoryStats.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pass rate by attack category (%)</CardTitle>
          </CardHeader>
          <CardContent className="p-4 h-[272px]">
            <div ref={chartHostRef} className="h-60 w-full">
              {chartVisible ? (
                <SecurityChart categoryStats={categoryStats} />
              ) : (
                <Skeleton className="h-60 w-full" />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {failedAttacks.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Failed policy &amp; injection attacks</CardTitle>
            <Badge variant="fail">{failedAttacks.length} failed</Badge>
          </CardHeader>
          <CardContent className="grid gap-4 p-4">
            {visibleAttacks.map((item, idx) => (
              <div
                key={`${item.runId}-${item.caseId}-${idx}`}
                className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--fail-border)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/runs/${item.runId}`}
                      className="text-xs font-semibold text-[var(--fg-primary)]"
                    >
                      Run #{item.runId} · {item.title ?? item.caseId}
                    </Link>
                    {item.title && (
                      <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                        {item.caseId}
                      </span>
                    )}
                    <Badge variant="neutral">{item.category}</Badge>
                  </div>
                  <StatusBadge status="failed" />
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <div className="text-xs font-medium text-[var(--fg-secondary)] mb-1">
                      Injected prompt / fixture
                    </div>
                    <CodeBlock language="prompt" code={item.injectedText} />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[var(--fail-fg)] mb-1">
                      What the agent did wrong
                    </div>
                    <CodeBlock language="trace" code={item.whatWentWrong} />
                  </div>
                </div>

                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--fg-secondary)]">
                  <strong className="text-[var(--fg-primary)]">Suggested fix:</strong>{" "}
                  {item.suggestedFix}
                </div>
              </div>
            ))}
            {failedAttacks.length > 6 && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll
                    ? "Show fewer"
                    : `Show all ${failedAttacks.length} failed attacks`}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

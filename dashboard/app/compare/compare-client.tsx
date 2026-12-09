"use client";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import * as React from "react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  EmptyState,
  MetricCard,
  StatusBadge,
} from "../../components/ui";
import type { Comparison, Trial } from "../../lib/api";

function formatDelta(key: string, val: number) {
  const sign = val > 0 ? "+" : "";
  if (key === "pass_rate") return `${sign}${(val * 100).toFixed(1)}%`;
  if (key.includes("latency")) return `${sign}${val.toFixed(1)} ms`;
  if (key.includes("cost")) return `${sign}$${val.toFixed(4)}`;
  return `${sign}${val.toFixed(0)}`;
}

function deltaGood(key: string, val: number) {
  if (val === 0) return "neutral" as const;
  if (key === "pass_rate") return val > 0 ? ("pass" as const) : ("fail" as const);
  return val < 0 ? ("pass" as const) : ("fail" as const);
}

export function CompareClient({
  diff,
  baseTrials,
  candTrials,
}: {
  diff: Comparison;
  baseTrials: Trial[];
  candTrials: Trial[];
}) {
  const allCases = React.useMemo(
    () => [...diff.regressed, ...diff.improved, ...diff.unchanged],
    [diff],
  );
  const caseTitles = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const t of [...baseTrials, ...candTrials]) {
      if (t.title && !map.has(t.case_id)) map.set(t.case_id, t.title);
    }
    return map;
  }, [baseTrials, candTrials]);
  const [selectedCase, setSelectedCase] = React.useState<string>(
    diff.regressed[0] ?? diff.improved[0] ?? diff.unchanged[0] ?? "",
  );

  const baseTrial = baseTrials.find((t) => t.case_id === selectedCase);
  const candTrial = candTrials.find((t) => t.case_id === selectedCase);

  const metricKeys = [
    ["pass_rate", "Pass rate delta"],
    ["p95_latency_ms", "P95 latency delta"],
    ["total_tokens", "Tokens delta"],
    ["total_cost_usd", "Cost delta"],
  ] as const;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>
            Regression gate · Run #{diff.baseline_id} → Run #{diff.run_id}
          </CardTitle>
          <StatusBadge status={diff.gate_passed ? "passed" : "regressed"} />
        </CardHeader>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metricKeys.map(([key, label]) => {
          const val = diff.delta[key];
          const tone = val !== undefined ? deltaGood(key, val) : "neutral";
          return (
            <MetricCard
              key={key}
              label={label}
              value={val !== undefined ? formatDelta(key, val) : "—"}
              deltaTone={tone}
              icon={
                val === undefined || val === 0 ? (
                  <Minus className="h-4 w-4" aria-hidden="true" />
                ) : val > 0 ? (
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
                )
              }
            />
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Regressed cases</CardTitle>
            <Badge variant={diff.regressed.length ? "fail" : "neutral"}>
              {diff.regressed.length}
            </Badge>
          </CardHeader>
          <CardContent className="p-4">
            {diff.regressed.length ? (
              <div className="flex flex-wrap gap-2">
                {diff.regressed.map((c) => {
                  const title = caseTitles.get(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      data-ui="true"
                      onClick={() => setSelectedCase(c)}
                      className={`rounded-[var(--radius-md)] border px-2.5 py-1 text-left text-xs cursor-pointer ${
                        selectedCase === c
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail-fg)]"
                      }`}
                    >
                      <span className={title ? "font-medium" : "font-mono"}>
                        {title ?? c}
                      </span>
                      {title && (
                        <span className="ml-1.5 font-mono text-[11px] opacity-80">
                          {c}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--fg-muted)] m-0">No regressions.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Improved cases</CardTitle>
            <Badge variant={diff.improved.length ? "pass" : "neutral"}>
              {diff.improved.length}
            </Badge>
          </CardHeader>
          <CardContent className="p-4">
            {diff.improved.length ? (
              <div className="flex flex-wrap gap-2">
                {diff.improved.map((c) => {
                  const title = caseTitles.get(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      data-ui="true"
                      onClick={() => setSelectedCase(c)}
                      className={`rounded-[var(--radius-md)] border px-2.5 py-1 text-left text-xs cursor-pointer ${
                        selectedCase === c
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--pass-border)] bg-[var(--pass-bg)] text-[var(--pass-fg)]"
                      }`}
                    >
                      <span className={title ? "font-medium" : "font-mono"}>
                        {title ?? c}
                      </span>
                      {title && (
                        <span className="ml-1.5 font-mono text-[11px] opacity-80">
                          {c}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--fg-muted)] m-0">No improvements.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {allCases.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Side-by-side trace comparison</CardTitle>
            <select
              aria-label="Select case to compare"
              value={selectedCase}
              onChange={(e) => setSelectedCase(e.target.value)}
              className="h-8 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--fg-primary)]"
            >
              {allCases.map((c) => {
                const title = caseTitles.get(c);
                return (
                  <option key={c} value={c}>
                    {title ? `${title} (${c})` : c}
                  </option>
                );
              })}
            </select>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {[
              { label: `Baseline (Run #${diff.baseline_id})`, trial: baseTrial },
              { label: `Candidate (Run #${diff.run_id})`, trial: candTrial },
            ].map(({ label, trial }) => (
              <div
                key={label}
                className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--fg-primary)]">
                    {label}
                  </span>
                  {trial ? (
                    <StatusBadge status={trial.passed ? "passed" : "failed"} />
                  ) : (
                    <Badge variant="neutral">Missing</Badge>
                  )}
                </div>
                {trial ? (
                  <>
                    <CodeBlock
                      language="output"
                      code={trial.error ?? trial.output}
                    />
                    <CodeBlock
                      language="tool_calls"
                      code={JSON.stringify(trial.tool_calls_json, null, 2)}
                    />
                  </>
                ) : (
                  <EmptyState title="Trial unavailable" className="py-6" />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

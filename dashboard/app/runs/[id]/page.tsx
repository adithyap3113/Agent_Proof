import { load as parseYaml } from "js-yaml";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/shell/page-header";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  MetricCard,
  StatusBadge,
  type EvalStatus,
} from "../../../components/ui";
import { pct, run, suite, trials } from "../../../lib/api";
import { Refresh } from "./refresh";
import { RunDetailClient } from "./run-detail-client";

function extractCaseInputs(yamlText: string): Record<string, string> {
  try {
    const parsed = parseYaml(yamlText) as {
      cases?: Array<{ id?: string; input?: string }>;
    };
    const map: Record<string, string> = {};
    for (const c of parsed?.cases ?? []) {
      if (c?.id && typeof c.input === "string") {
        map[c.id] = c.input;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();

  const [r, rows] = await Promise.all([run(id), trials(id)]);
  const s = await suite(r.suite_id).catch(() => null);
  const caseInputs = s ? extractCaseInputs(s.yaml_text) : {};
  const m = r.metrics_json;
  const baselineId = r.config_json?.baseline_id;

  const badgeStatus: EvalStatus =
    r.status === "running"
      ? "running"
      : r.status === "queued"
        ? "queued"
        : r.status === "failed"
          ? "failed"
          : m.gate_passed === false
            ? "regressed"
            : "passed";

  return (
    <div className="grid gap-6">
      <PageHeader
        title={`Run #${id}`}
        description={`${s?.name ?? `Suite ${r.suite_id}`} · ${r.agent_url}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={badgeStatus} />
            {r.is_baseline && <Badge variant="accent">Baseline</Badge>}
            {baselineId && (
              <Link
                href={`/compare?a=${baselineId}&b=${id}`}
                className="text-xs font-medium text-[var(--accent-text)]"
              >
                Compare vs baseline #{baselineId}
              </Link>
            )}
          </div>
        }
      />

      {["running", "queued"].includes(r.status) && <Refresh runId={id} />}
      {m.error && <ErrorState title="Run failed" description={m.error} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Pass rate" value={pct(m.pass_rate)} />
        <MetricCard
          label="Gate"
          value={
            m.gate_passed === undefined
              ? "Pending"
              : m.gate_passed
                ? "Pass"
                : "Fail"
          }
          deltaTone={
            m.gate_passed === undefined
              ? "neutral"
              : m.gate_passed
                ? "pass"
                : "fail"
          }
        />
        <MetricCard
          label="P95 latency"
          value={m.p95_latency_ms != null ? `${m.p95_latency_ms.toFixed(1)} ms` : "—"}
        />
        <MetricCard
          label="Tokens / Cost"
          value={m.total_tokens ?? "—"}
          hint={`$${(m.total_cost_usd ?? 0).toFixed(4)} USD`}
        />
      </div>

      <RunDetailClient
        runId={id}
        rows={rows}
        flakyCases={m.flaky_cases ?? []}
        caseInputs={caseInputs}
      />

      {((m.failure_clusters &&
        (Object.keys(m.failure_clusters.by_grader ?? {}).length > 0 ||
          Object.keys(m.failure_clusters.by_error_pattern ?? {}).length > 0)) ||
        (m.flakiness_ranking?.length ?? 0) > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {m.failure_clusters && (
            <Card>
              <CardHeader>
                <CardTitle>Failure clusters</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 p-4 text-xs">
                {Object.entries(m.failure_clusters.by_grader ?? {}).map(
                  ([grader, cases]) => (
                    <div
                      key={grader}
                      className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-mono font-semibold text-[var(--fg-primary)]">
                          {grader}
                        </span>
                        <Badge variant="fail">{cases.length}</Badge>
                      </div>
                      <div className="font-mono text-[var(--fg-secondary)]">
                        {cases.join(", ")}
                      </div>
                    </div>
                  ),
                )}
                {Object.entries(m.failure_clusters.by_error_pattern ?? {}).map(
                  ([pattern, cases]) => (
                    <div
                      key={pattern}
                      className="rounded-[var(--radius-md)] border border-[var(--fail-border)] bg-[var(--fail-bg)]/40 p-3"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-mono font-semibold text-[var(--fail-fg)]">
                          {pattern}
                        </span>
                        <Badge variant="fail">{cases.length}</Badge>
                      </div>
                      <div className="font-mono text-[var(--fg-secondary)]">
                        {cases.join(", ")}
                      </div>
                    </div>
                  ),
                )}
              </CardContent>
            </Card>
          )}

          {(m.flakiness_ranking?.length ?? 0) > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Flakiness ranking</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 p-4 text-xs">
                {m.flakiness_ranking!.map((item) => (
                  <div
                    key={item.case_id}
                    className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--warn-border)] bg-[var(--warn-bg)]/40 px-3 py-2"
                  >
                    <span className="font-mono font-medium text-[var(--fg-primary)]">
                      {item.case_id}
                    </span>
                    <Badge variant="warn">
                      {item.passed_trials}/{item.total_trials} passed (
                      {(item.pass_rate * 100).toFixed(0)}%)
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

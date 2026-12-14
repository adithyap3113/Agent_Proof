import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Coins,
  Layers,
  Play,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "../components/shell/page-header";
import { OverviewCharts, type TrendPoint } from "./overview-charts";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  MetricCard,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type EvalStatus,
} from "../components/ui";
import { DEMO_DISABLED_TOOLTIP, isDemoMode, pct, runs, start, suites, type Run } from "../lib/api";

function runBadgeStatus(r: Run): EvalStatus {
  if (r.status === "running") return "running";
  if (r.status === "queued") return "queued";
  if (r.status === "failed") return "failed";
  if (r.metrics_json.gate_passed === false) return "regressed";
  if ((r.metrics_json.flaky_cases?.length ?? 0) > 0) return "flaky";
  return "passed";
}

export default async function Home() {
  const demoMode = isDemoMode();
  const [ss, rr] = await Promise.all([
    suites(),
    runs(new URLSearchParams({ limit: "10" })),
  ]);
  const suiteMap = new Map(ss.map((s) => [s.id, s.name]));

  async function launch(form: FormData) {
    "use server";
    if (isDemoMode()) {
      throw new Error(DEMO_DISABLED_TOOLTIP);
    }
    const t = String(form.get("trials") ?? "");
    const row = await start(
      Number(form.get("suite")),
      String(form.get("url")),
      t ? Number(t) : undefined,
    );
    redirect("/runs/" + row.id);
  }

  const completed = rr.filter((r) => r.status === "completed");
  const latest = completed[0];
  const latestPass = latest?.metrics_json.pass_rate;
  const baselineDelta = latest?.metrics_json.comparison?.delta?.pass_rate;

  const openRegressions = completed.reduce(
    (sum, r) => sum + (r.metrics_json.comparison?.regressed?.length ?? 0),
    0,
  );

  const injectionSuiteIds = new Set(
    ss
      .filter((s) => /category:\s*["']?injection["']?/i.test(s.yaml_text))
      .map((s) => s.id),
  );
  const injRuns = completed.filter((r) => injectionSuiteIds.has(r.suite_id));
  const securityScore = injRuns[0]?.metrics_json.pass_rate ?? null;

  const avgCost = completed.length
    ? completed.reduce(
        (s, r) => s + (r.metrics_json.total_cost_usd ?? 0),
        0,
      ) / completed.length
    : 0;

  const trendData: TrendPoint[] = completed
    .slice(0, 12)
    .reverse()
    .map((r) => ({
      run: `#${r.id}`,
      passRate: Number(((r.metrics_json.pass_rate ?? 0) * 100).toFixed(1)),
      p50: Number((r.metrics_json.p50_latency_ms ?? 0).toFixed(1)),
      p95: Number((r.metrics_json.p95_latency_ms ?? 0).toFixed(1)),
      cost: Number((r.metrics_json.total_cost_usd ?? 0).toFixed(4)),
    }));

  const attentionItems = completed
    .flatMap((r) => {
      const reg = r.metrics_json.comparison?.regressed ?? [];
      const flaky = r.metrics_json.flaky_cases ?? [];
      const items: { runId: number; suite: string; type: "regressed" | "flaky"; caseId: string }[] = [];
      for (const c of reg) {
        items.push({
          runId: r.id,
          suite: suiteMap.get(r.suite_id) ?? `Suite ${r.suite_id}`,
          type: "regressed",
          caseId: c,
        });
      }
      for (const c of flaky) {
        items.push({
          runId: r.id,
          suite: suiteMap.get(r.suite_id) ?? `Suite ${r.suite_id}`,
          type: "flaky",
          caseId: c,
        });
      }
      return items;
    })
    .slice(0, 10);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Evaluation overview"
        description="Monitor agent pass rates, regression gates, latency, and security posture."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Latest pass rate"
          value={pct(latestPass)}
          hint={latest ? `Run #${latest.id} (${suiteMap.get(latest.suite_id) ?? "Suite"})` : "No completed runs"}
          icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          label="Change vs baseline"
          value={
            baselineDelta !== undefined
              ? `${baselineDelta >= 0 ? "+" : ""}${(baselineDelta * 100).toFixed(1)}%`
              : "—"
          }
          deltaTone={
            baselineDelta === undefined
              ? "neutral"
              : baselineDelta >= 0
                ? "pass"
                : "fail"
          }
          delta={
            baselineDelta === undefined
              ? undefined
              : baselineDelta >= 0
                ? "Stable"
                : "Dropped"
          }
          hint="Latest run delta"
          icon={<Activity className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          label="Total runs"
          value={rr.length}
          hint={`${ss.length} suites · ${rr.filter((r) => r.is_baseline).length} baselines`}
          icon={<Layers className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          label="Open regressions"
          value={openRegressions}
          deltaTone={openRegressions > 0 ? "fail" : "pass"}
          delta={openRegressions > 0 ? "Action needed" : "Clean"}
          hint="Across completed runs"
          icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          label="Security score"
          value={pct(securityScore)}
          hint={injRuns[0] ? `Latest policy run (#${injRuns[0].id})` : "No policy runs yet"}
          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          label="Avg cost per run"
          value={`$${avgCost.toFixed(4)}`}
          hint="Agent-reported USD"
          icon={<Coins className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      <OverviewCharts data={trendData} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent runs</CardTitle>
            <Link href="/runs" className="text-xs font-medium text-[var(--accent-text)]">
              View all
            </Link>
          </CardHeader>
          {rr.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Run</TableHead>
                  <TableHead>Suite</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Pass rate</TableHead>
                  <TableHead>Baseline</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rr.slice(0, 8).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs">
                      <Link href={`/runs/${r.id}`}>#{r.id}</Link>
                    </TableCell>
                    <TableCell>{suiteMap.get(r.suite_id) ?? `Suite ${r.suite_id}`}</TableCell>
                    <TableCell>
                      <StatusBadge status={runBadgeStatus(r)} />
                    </TableCell>
                    <TableCell>{pct(r.metrics_json.pass_rate)}</TableCell>
                    <TableCell>
                      {r.is_baseline ? (
                        <Badge variant="accent">Baseline</Badge>
                      ) : (
                        <span className="text-[var(--fg-muted)]">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <CardContent>
              <EmptyState
                icon={<Play className="h-5 w-5" aria-hidden="true" />}
                title="No evaluation runs yet"
                description="Start an evaluation below or run the seed script."
              />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
            <Badge variant={attentionItems.length ? "fail" : "pass"}>
              {attentionItems.length}
            </Badge>
          </CardHeader>
          <CardContent className="p-4">
            {attentionItems.length ? (
              <ul className="m-0 list-none p-0 grid gap-2.5">
                {attentionItems.map((item, idx) => (
                  <li
                    key={`${item.runId}-${item.caseId}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/runs/${item.runId}`}
                        className="font-mono font-medium text-[var(--fg-primary)] truncate block"
                      >
                        {item.caseId}
                      </Link>
                      <span className="text-[var(--fg-muted)]">
                        Run #{item.runId} · {item.suite}
                      </span>
                    </div>
                    <StatusBadge status={item.type} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No regressions or flaky cases"
                description="All completed runs are passing cleanly."
                className="py-8"
              />
            )}
          </CardContent>
        </Card>
      </div>

      <section id="start-eval">
        <Card>
          <CardHeader>
            <CardTitle>Start an evaluation</CardTitle>
          </CardHeader>
          <CardContent>
            {ss.length ? (
              <form action={launch} data-unstyled="true" className="flex flex-wrap items-end gap-4">
                <label className="grid gap-1.5 text-xs font-medium text-[var(--fg-secondary)]">
                  <span>Suite</span>
                  <select
                    aria-label="Suite"
                    name="suite"
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
                  >
                    {ss.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-medium text-[var(--fg-secondary)] flex-1 min-w-56">
                  <span>Agent endpoint</span>
                  <input
                    type="url"
                    required
                    name="url"
                    defaultValue={
                      demoMode
                        ? "demo-agent (fixed)"
                        : (process.env.DEFAULT_AGENT_URL ?? "http://127.0.0.1:8101/agent")
                    }
                    disabled={demoMode}
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-medium text-[var(--fg-secondary)] w-32">
                  <span>Trials override</span>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    placeholder="Default"
                    name="trials"
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={demoMode}
                  title={demoMode ? DEMO_DISABLED_TOOLTIP : undefined}
                  className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-solid)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer border-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Start run
                </button>
              </form>
            ) : (
              <EmptyState
                title="No suites registered"
                description="Register a suite through the Suites editor, runner API, or seed script."
                action={<Link href="/suites">Go to Suites</Link>}
              />
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

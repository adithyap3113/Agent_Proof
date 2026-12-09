import { PageHeader } from "../../components/shell/page-header";
import { runs, suites } from "../../lib/api";
import { RunsTable } from "./runs-table";

export default async function History() {
  const [rr, ss] = await Promise.all([
    runs(new URLSearchParams({ limit: "20" })),
    suites(),
  ]);
  const slimRuns = rr.map((r) => ({
    ...r,
    metrics_json: {
      pass_rate: r.metrics_json.pass_rate,
      p95_latency_ms: r.metrics_json.p95_latency_ms,
      total_cost_usd: r.metrics_json.total_cost_usd,
      gate_passed: r.metrics_json.gate_passed,
      flaky_cases: r.metrics_json.flaky_cases,
      comparison: r.metrics_json.comparison
        ? {
            baseline_id: r.metrics_json.comparison.baseline_id,
            run_id: r.metrics_json.comparison.run_id,
            regressed: r.metrics_json.comparison.regressed,
            improved: [],
            unchanged: [],
            delta: r.metrics_json.comparison.delta,
            gate_passed: r.metrics_json.comparison.gate_passed,
          }
        : undefined,
    },
  }));
  const slimSuites = ss.map((s) => ({ ...s, yaml_text: "" }));
  return (
    <>
      <PageHeader
        title="Run history"
        description="Filter, sort, and inspect past evaluation runs."
      />
      <RunsTable runs={slimRuns} suites={slimSuites} />
    </>
  );
}

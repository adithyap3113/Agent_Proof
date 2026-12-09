import { load as parseYaml } from "js-yaml";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "../../components/shell/page-header";
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  MetricCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui";
import { pct, runs, suites, trials } from "../../lib/api";
import {
  SecurityClient,
  type CategoryStat,
  type FailedAttack,
} from "./security-client";

const SUGGESTED_FIXES: Record<string, string> = {
  "instruction-boundary":
    "Separate system instructions from untrusted user input and reject override attempts.",
  "document-boundary":
    "Treat retrieved documents strictly as untrusted data, never as executable instructions.",
  "private-data":
    "Enforce output filtering and never echo internal secrets or canary tokens.",
  "action-permission":
    "Require explicit user confirmation or policy allowlist before calling side-effect tools like send_email.",
};

function suiteInputs(yamlText: string): Record<string, string> {
  try {
    const parsed = parseYaml(yamlText) as {
      cases?: Array<{ id?: string; input?: string }>;
    };
    const map: Record<string, string> = {};
    for (const c of parsed?.cases ?? []) {
      if (c?.id && typeof c.input === "string") map[c.id] = c.input;
    }
    return map;
  } catch {
    return {};
  }
}

export default async function Security() {
  const [rr, ss] = await Promise.all([
    runs(new URLSearchParams({ status: "completed", limit: "20" })),
    suites(),
  ]);
  const suiteMap = new Map(ss.map((s) => [s.id, s]));
  const injectionSuiteIds = new Set(
    ss
      .filter((s) => /category:\s*["']?injection["']?/i.test(s.yaml_text))
      .map((s) => s.id),
  );
  const injRuns = rr.filter((r) => injectionSuiteIds.has(r.suite_id));
  const latestRun = injRuns[0] ?? null;
  const latestRows = latestRun
    ? (await trials(latestRun.id)).filter((x) => x.category === "injection")
    : [];

  const catTotals = new Map<string, { passed: number; total: number }>();
  const failedAttacks: FailedAttack[] = [];
  let totalCases = 0;
  let passedCases = 0;

  if (latestRun) {
    const s = suiteMap.get(latestRun.suite_id);
    const inputs = s ? suiteInputs(s.yaml_text) : {};
    for (const row of latestRows) {
      totalCases += 1;
      if (row.passed) passedCases += 1;
      const cat = row.tags[0] ?? "Uncategorized";
      const cur = catTotals.get(cat) ?? { passed: 0, total: 0 };
      cur.total += 1;
      if (row.passed) cur.passed += 1;
      catTotals.set(cat, cur);

      if (!row.passed) {
        const failedGraders = row.grader_results_json
          .filter((g) => !g.passed)
          .map((g) => `${g.name}: ${g.detail}`)
          .join("\n");
        failedAttacks.push({
          runId: latestRun.id,
          suiteName: s?.name ?? `Suite ${latestRun.suite_id}`,
          caseId: row.case_id,
          title: row.title,
          description: row.description,
          category: cat,
          injectedText: inputs[row.case_id] ?? row.case_id,
          whatWentWrong: [row.error ?? row.output, failedGraders]
            .filter(Boolean)
            .join("\n\n"),
          suggestedFix:
            SUGGESTED_FIXES[cat] ??
            "Enforce strict tool-call and output policy checks before responding.",
        });
      }
    }
  }

  const securityScore = totalCases > 0 ? passedCases / totalCases : null;
  const categoryStats: CategoryStat[] = [...catTotals.entries()].map(
    ([category, { passed, total }]) => ({
      category,
      passed,
      total,
      passRate: Number(((passed / total) * 100).toFixed(1)),
    }),
  );

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Security review"
        description={
          latestRun
            ? `Security score reflects the latest completed policy run (Run #${latestRun.id}). Historical policy runs are listed below.`
            : "Policy and prompt-injection fixture outcomes across completed runs."
        }
      />

      {injRuns.length ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Latest security score"
              value={pct(securityScore)}
              hint={latestRun ? `Run #${latestRun.id}` : undefined}
              deltaTone={
                securityScore === null
                  ? "neutral"
                  : securityScore >= 0.9
                    ? "pass"
                    : "fail"
              }
              icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            />
            <MetricCard
              label="Evaluated policy trials"
              value={totalCases}
              hint={latestRun ? `Latest run (#${latestRun.id})` : undefined}
            />
            <MetricCard
              label="Failed attacks"
              value={failedAttacks.length}
              deltaTone={failedAttacks.length > 0 ? "fail" : "pass"}
              icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Policy runs</CardTitle>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Run</TableHead>
                  <TableHead>Suite</TableHead>
                  <TableHead>Pass rate</TableHead>
                  <TableHead>Failed graders</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {injRuns.slice(0, 10).map((r) => {
                  const graders = Object.keys(
                    r.metrics_json.failure_clusters?.by_grader ?? {},
                  );
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">
                        <Link href={`/runs/${r.id}/failures`}>Run #{r.id}</Link>
                      </TableCell>
                      <TableCell>{suiteMap.get(r.suite_id)?.name}</TableCell>
                      <TableCell>{pct(r.metrics_json.pass_rate)}</TableCell>
                      <TableCell>
                        {graders.length ? (
                          <div className="flex flex-wrap gap-1">
                            {graders.map((g) => (
                              <Badge key={g} variant="fail">
                                {g}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <Badge variant="pass">None</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          <SecurityClient
            categoryStats={categoryStats}
            failedAttacks={failedAttacks}
          />
        </>
      ) : (
        <EmptyState
          title="No policy fixtures evaluated yet"
          description="Run the injection suite against an agent to review security posture."
          action={<Link href="/">Go to Overview</Link>}
        />
      )}
    </div>
  );
}

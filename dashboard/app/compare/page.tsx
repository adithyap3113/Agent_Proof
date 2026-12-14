import { PageHeader } from "../../components/shell/page-header";
import { Card, CardContent, EmptyState, ErrorState } from "../../components/ui";
import { compare, runs, suites, trials } from "../../lib/api";
import { CompareClient } from "./compare-client";

export default async function Compare({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const p = await searchParams;
  const [rr, ss] = await Promise.all([
    runs(new URLSearchParams({ status: "completed" })),
    suites(),
  ]);
  const suiteMap = new Map(ss.map((s) => [s.id, s.name]));
  const a = rr.find((r) => r.id === Number(p.a));
  const b = rr.find((r) => r.id === Number(p.b));
  const mismatch = a && b && a.suite_id !== b.suite_id;
  const validPair = a && b && !mismatch;

  const [diff, baseTrials, candTrials] = validPair
    ? await Promise.all([compare(a.id, b.id), trials(a.id), trials(b.id)])
    : [null, [], []];

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Compare runs"
        description="Compare a baseline and candidate run side by side."
      />

      {rr.length ? (
        <Card>
          <CardContent className="p-4">
            <form data-unstyled="true" className="flex flex-wrap items-end gap-4">
              {[
                ["a", "Baseline", p.a],
                ["b", "Candidate", p.b],
              ].map(([key, label, v]) => (
                <label
                  key={key}
                  className="grid gap-1.5 text-xs font-medium text-[var(--fg-secondary)] min-w-56"
                >
                  <span>{label}</span>
                  <select
                    name={key}
                    defaultValue={v}
                    required
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
                  >
                    <option value="">Select a run</option>
                    {rr.map((r) => (
                      <option value={r.id} key={r.id}>
                        Run {r.id} · {suiteMap.get(r.suite_id) ?? `Suite ${r.suite_id}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                type="submit"
                className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-solid)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer border-0"
              >
                Compare
              </button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="No completed runs to compare"
          description="Complete two runs of the same suite to inspect regressions."
        />
      )}

      {mismatch && (
        <ErrorState
          title="Suite mismatch"
          description="Select two runs belonging to the same suite."
        />
      )}

      {diff && (
        <CompareClient
          diff={diff}
          baseTrials={baseTrials}
          candTrials={candTrials}
        />
      )}
    </div>
  );
}

// to test it
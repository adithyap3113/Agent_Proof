"use client";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Search,
  Terminal,
  XCircle,
} from "lucide-react";
import * as React from "react";
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownTrigger,
  EmptyState,
  Input,
  Sheet,
  SheetContent,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type EvalStatus,
} from "../../../components/ui";
import type { Trial } from "../../../lib/api";

export function RunDetailClient({
  runId,
  rows,
  flakyCases,
  caseInputs,
}: {
  runId: number;
  rows: Trial[];
  flakyCases: string[];
  caseInputs: Record<string, string>;
}) {
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "passed" | "failed" | "flaky"
  >("all");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [tagFilter, setTagFilter] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Trial | null>(null);

  const flakySet = React.useMemo(() => new Set(flakyCases), [flakyCases]);
  const categories = React.useMemo(
    () => [...new Set(rows.map((r) => r.category))].sort(),
    [rows],
  );
  const tags = React.useMemo(
    () => [...new Set(rows.flatMap((r) => r.tags))].sort(),
    [rows],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "passed" && !r.passed) return false;
      if (statusFilter === "failed" && r.passed) return false;
      if (statusFilter === "flaky" && !flakySet.has(r.case_id)) return false;
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (tagFilter && !r.tags.includes(tagFilter)) return false;
      if (
        q &&
        !r.case_id.toLowerCase().includes(q) &&
        !(r.title ?? "").toLowerCase().includes(q) &&
        !r.output.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, statusFilter, categoryFilter, tagFilter, query, flakySet]);

  function trialStatus(r: Trial): EvalStatus {
    if (flakySet.has(r.case_id)) return "flaky";
    return r.passed ? "passed" : "failed";
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "passed", "failed", "flaky"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "primary" : "outline"}
              onClick={() => setStatusFilter(st)}
            >
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </Button>
          ))}
        </div>

        <Dropdown>
          <DropdownTrigger asChild>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download report</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </DropdownTrigger>
          <DropdownContent>
            <DropdownItem asChild>
              <a href={`/api/runs/${runId}/report?format=json`} download>
                JSON report (.json)
              </a>
            </DropdownItem>
            <DropdownItem asChild>
              <a href={`/api/runs/${runId}/report?format=markdown`} download>
                Markdown summary (.md)
              </a>
            </DropdownItem>
            <DropdownItem asChild>
              <a href={`/api/runs/${runId}/report?format=html`} download>
                Standalone HTML (.html)
              </a>
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 min-w-48">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Filter cases"
              placeholder="Search case ID or output…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by tag"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {filtered.length ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Case</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Trial</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead>Tool calls</TableHead>
                <TableHead>Latency</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow
                  key={r.id}
                  onClick={() => setSelected(r)}
                  className="cursor-pointer"
                >
                  <TableCell>
                    <button
                      type="button"
                      data-ui="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(r);
                      }}
                      className="bg-transparent border-0 p-0 text-left text-xs font-medium text-[var(--fg-primary)] hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      <span className={r.title ? "block" : "block font-mono"}>
                        {r.title ?? r.case_id}
                      </span>
                      {r.title && (
                        <span className="block font-mono text-[11px] font-normal text-[var(--fg-muted)]">
                          {r.case_id}
                        </span>
                      )}
                    </button>
                    {r.tags.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {r.tags.map((t) => (
                          <Badge key={t} variant="neutral">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-[var(--fg-secondary)]">
                    {r.category}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.trial}</TableCell>
                  <TableCell>
                    <StatusBadge status={trialStatus(r)} />
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[var(--fg-secondary)]">
                    {r.tool_calls_json.length}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {r.latency_ms.toFixed(1)} ms
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <EmptyState
          title="No trials match this filter"
          description="Adjust your search or status filter."
        />
      )}

      <Sheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent
          title={selected ? (selected.title ?? selected.case_id) : "Trace"}
          description={
            selected
              ? `${selected.case_id} · Trial ${selected.trial} · ${selected.category} · ${selected.latency_ms.toFixed(1)} ms · ${selected.tokens ?? 0} tokens · $${(selected.cost_usd ?? 0).toFixed(4)}`
              : undefined
          }
        >
          {selected && (
            <div className="grid gap-5">
              {selected.description && (
                <p className="m-0 text-xs text-[var(--fg-secondary)]">
                  {selected.description}
                </p>
              )}
              <div className="flex items-center gap-2">
                <StatusBadge status={trialStatus(selected)} />
                {selected.tags.map((t) => (
                  <Badge key={t} variant="neutral">
                    {t}
                  </Badge>
                ))}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)] mb-2">
                  Trace timeline
                </h3>
                <div className="grid gap-3 border-l-2 border-[var(--border-strong)] pl-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--fg-secondary)] mb-1">
                      1. Input prompt
                    </div>
                    <CodeBlock
                      language="text"
                      code={caseInputs[selected.case_id] ?? "(Prompt from suite)"}
                    />
                  </div>

                  {selected.tool_calls_json.map((tc, idx) => (
                    <div key={idx}>
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)] mb-1">
                        <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {idx + 2}. Tool call: <code className="font-mono">{tc.name}</code>
                        </span>
                      </div>
                      <CodeBlock
                        language="json"
                        code={JSON.stringify(
                          { name: tc.name, args: tc.args, result: tc.result },
                          null,
                          2,
                        )}
                      />
                    </div>
                  ))}

                  <div>
                    <div className="text-xs font-medium text-[var(--fg-secondary)] mb-1">
                      {selected.tool_calls_json.length + 2}. Final output
                    </div>
                    <CodeBlock
                      language="text"
                      code={selected.error ?? selected.output}
                    />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)] mb-2">
                  Grader verdicts
                </h3>
                <ul className="m-0 list-none p-0 grid gap-2">
                  {selected.grader_results_json.map((g) => (
                    <li
                      key={g.name}
                      className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-3 text-xs"
                    >
                      {g.passed ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[var(--pass-fg)] mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="h-4 w-4 shrink-0 text-[var(--fail-fg)] mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div>
                        <div className="font-mono font-semibold text-[var(--fg-primary)]">
                          {g.name}
                        </div>
                        <div className="text-[var(--fg-secondary)] mt-0.5">
                          {g.detail}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

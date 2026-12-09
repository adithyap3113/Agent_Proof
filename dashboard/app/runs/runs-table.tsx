"use client";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type EvalStatus,
} from "../../components/ui";
import { formatDuration, pct, type Run, type Suite } from "../../lib/api";

type RunRow = Run & { suiteName: string; regressionCount: number };

function badgeFor(r: Run): EvalStatus {
  if (r.status === "running") return "running";
  if (r.status === "queued") return "queued";
  if (r.status === "failed") return "failed";
  if (r.metrics_json.gate_passed === false) return "regressed";
  if ((r.metrics_json.flaky_cases?.length ?? 0) > 0) return "flaky";
  return "passed";
}

export function RunsTable({
  runs,
  suites,
}: {
  runs: Run[];
  suites: Suite[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = React.useState(
    searchParams.get("status") ?? "",
  );
  const [suiteFilter, setSuiteFilter] = React.useState(
    searchParams.get("suite_id") ?? "",
  );
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "id", desc: true },
  ]);

  const suiteMap = React.useMemo(
    () => new Map(suites.map((s) => [s.id, s.name])),
    [suites],
  );

  React.useEffect(() => {
    const next = new URLSearchParams();
    if (search.trim()) next.set("q", search.trim());
    if (statusFilter) next.set("status", statusFilter);
    if (suiteFilter) next.set("suite_id", suiteFilter);
    const qs = next.toString();
    if (qs === searchParams.toString()) return;
    router.replace(qs ? `/runs?${qs}` : "/runs", { scroll: false });
  }, [search, statusFilter, suiteFilter, router, searchParams]);

  const data = React.useMemo<RunRow[]>(() => {
    const q = search.trim().toLowerCase();
    return runs
      .map((r) => ({
        ...r,
        suiteName: suiteMap.get(r.suite_id) ?? `Suite ${r.suite_id}`,
        regressionCount: r.metrics_json.comparison?.regressed?.length ?? 0,
      }))
      .filter((r) => {
        if (statusFilter && r.status !== statusFilter) return false;
        if (suiteFilter && String(r.suite_id) !== suiteFilter) return false;
        if (
          q &&
          !`${r.id}`.includes(q) &&
          !r.suiteName.toLowerCase().includes(q) &&
          !r.agent_url.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [runs, suiteMap, search, statusFilter, suiteFilter]);

  const columns = React.useMemo<ColumnDef<RunRow>[]>(
    () => [
      {
        accessorKey: "id",
        header: "Run",
        cell: ({ row }) => (
          <div className="flex items-center gap-2 font-mono text-xs font-medium">
            <span>#{row.original.id}</span>
            {row.original.is_baseline && <Badge variant="accent">Baseline</Badge>}
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={badgeFor(row.original)} />,
      },
      {
        accessorKey: "suiteName",
        header: "Suite",
      },
      {
        accessorKey: "agent_url",
        header: "Agent",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-[var(--fg-secondary)]">
            {row.original.agent_url}
          </span>
        ),
      },
      {
        id: "pass_rate",
        accessorFn: (r) => r.metrics_json.pass_rate ?? -1,
        header: "Pass rate",
        cell: ({ row }) => pct(row.original.metrics_json.pass_rate),
      },
      {
        accessorKey: "regressionCount",
        header: "Regressions",
        cell: ({ row }) =>
          row.original.regressionCount > 0 ? (
            <Badge variant="fail">{row.original.regressionCount}</Badge>
          ) : (
            <span className="text-[var(--fg-muted)]">0</span>
          ),
      },
      {
        id: "duration",
        header: "Duration",
        accessorFn: (r) =>
          r.started_at && r.finished_at
            ? new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()
            : -1,
        cell: ({ row }) =>
          formatDuration(row.original.started_at, row.original.finished_at),
      },
      {
        id: "cost",
        header: "Cost",
        accessorFn: (r) => r.metrics_json.total_cost_usd ?? 0,
        cell: ({ row }) =>
          `$${(row.original.metrics_json.total_cost_usd ?? 0).toFixed(4)}`,
      },
      {
        accessorKey: "started_at",
        header: "Started",
        cell: ({ row }) =>
          row.original.started_at ? (
            <span className="font-mono text-xs text-[var(--fg-secondary)] whitespace-nowrap">
              {new Date(row.original.started_at)
                .toISOString()
                .replace("T", " ")
                .slice(0, 19)}{" "}
              UTC
            </span>
          ) : (
            "—"
          ),
      },
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 min-w-52">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Search runs"
              placeholder="Search by run ID, suite, or agent URL…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by suite"
            value={suiteFilter}
            onChange={(e) => setSuiteFilter(e.target.value)}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
          >
            <option value="">All suites</option>
            {suites.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--fg-primary)]"
          >
            <option value="">All statuses</option>
            {["queued", "running", "completed", "failed"].map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {data.length ? (
        <Card>
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => (
                    <TableHead key={header.id}>
                      <button
                        type="button"
                        data-ui="true"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                        <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  tabIndex={0}
                  role="link"
                  aria-label={`Open Run ${row.original.id}`}
                  onClick={() => router.push(`/runs/${row.original.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/runs/${row.original.id}`);
                    }
                  }}
                  className="cursor-pointer focus-visible:bg-[var(--bg-elevated)]"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between border-t border-[var(--border-default)] px-4 py-3 text-xs text-[var(--fg-secondary)]">
            <span>
              Showing {table.getRowModel().rows.length} of {data.length} runs (Page{" "}
              {table.getState().pagination.pageIndex + 1} of{" "}
              {Math.max(1, table.getPageCount())})
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <EmptyState
          title="No runs match your filters"
          description="Clear filters or start a new evaluation from the Overview page."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setStatusFilter("");
                setSuiteFilter("");
              }}
            >
              Reset filters
            </Button>
          }
        />
      )}
    </div>
  );
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";

type Run = {
  id: number;
  status: string;
  metrics_json: {
    pass_rate?: number;
    comparison?: { regressed: string[] };
    gate_passed?: boolean;
    error?: string;
    trial_errors?: number;
  };
};
export function makeServer(
  base = process.env.RUNNER_URL ?? "http://127.0.0.1:8000",
) {
  const server = new McpServer({ name: "agentproof", version: "1.0.0" });
  async function request(path: string, body?: unknown, timeout = 15000) {
    let response: Response;
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (process.env.RUNNER_API_KEY) {
      headers["Authorization"] = `Bearer ${process.env.RUNNER_API_KEY}`;
    }
    try {
      response = await fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: Object.keys(headers).length ? headers : undefined,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      const err = error as Error & { cause?: { code?: string; message?: string } };
      const detail = err.cause?.code ?? err.cause?.message ?? err.message ?? String(error);
      throw new Error(`Runner unreachable at ${base}: ${detail}`);
    }
    if (!response.ok)
      throw new Error(
        `Runner HTTP ${response.status}: ${await response.text()}`,
      );
    return response.headers.get("content-type")?.includes("application/json")
      ? response.json()
      : response.text();
  }
  async function result(fn: () => Promise<unknown>) {
    try {
      const value = await fn();
      return {
        content: [
          {
            type: "text" as const,
            text: typeof value === "string" ? value : JSON.stringify(value),
          },
        ],
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `Runner request failed: ${String(error)}`,
          },
        ],
      };
    }
  }
  const id = z.number().int().positive();
  server.registerTool(
    "list_suites",
    { description: "List registered evaluation suites.", inputSchema: {} },
    () => result(() => request("/suites")),
  );
  server.registerTool(
    "get_report",
    {
      description: "Read the run report as JSON or Markdown.",
      inputSchema: {
        run_id: id,
        format: z.enum(["markdown", "json"]).default("markdown"),
      },
    },
    ({ run_id, format }) =>
      result(() => request(`/runs/${run_id}/report?format=${format}`)),
  );
  server.registerTool(
    "list_failures",
    {
      description: "List all failed trials, grader details and tool traces.",
      inputSchema: { run_id: id },
    },
    ({ run_id }) =>
      result(async () => {
        const rows: unknown[] = [];
        for (;;) {
          const page = await request(
            `/runs/${run_id}/results?failed_only=true&limit=100&offset=${rows.length}`,
          );
          rows.push(...page);
          if (page.length < 100) return rows;
        }
      }),
  );
  server.registerTool(
    "run_eval",
    {
      description:
        "Start a registered suite against a configured agent endpoint and wait for the regression gate.",
      inputSchema: {
        suite_id: id,
        agent_url: z.url(),
        trials: id.max(100).optional(),
        baseline: z.union([id, z.enum(["latest", "none"])]).optional(),
      },
    },
    (args) =>
      result(async () => {
        const timeout = Number(process.env.MCP_TIMEOUT_MS ?? 120000);
        if (!Number.isSafeInteger(timeout) || timeout < 1)
          throw new Error("Invalid MCP_TIMEOUT_MS");
        const deadline = Date.now() + timeout;
        let run: Run = await request("/runs", args, timeout);
        while (["queued", "running"].includes(run.status)) {
          const remaining = deadline - Date.now();
          if (remaining <= 0)
            throw new Error(`Timed out waiting for run ${run.id}`);
          await delay(Math.min(250, remaining));
          if (Date.now() >= deadline)
            throw new Error(`Timed out waiting for run ${run.id}`);
          run = await request(
            `/runs/${run.id}`,
            undefined,
            Math.max(1, deadline - Date.now()),
          );
        }
        if (run.status !== "completed")
          throw new Error(run.metrics_json.error ?? `Run ${run.id} failed`);
        const m = run.metrics_json;
        return {
          run_id: run.id,
          pass_rate: m.pass_rate,
          regressions: m.comparison?.regressed ?? [],
          gate_passed: m.gate_passed,
          trial_errors: m.trial_errors,
        };
      }),
  );
  server.registerTool(
    "get_run_comparison",
    {
      description:
        "Compare a baseline run and candidate run for regressions and metric deltas.",
      inputSchema: {
        baseline_id: id,
        run_id: id,
      },
    },
    ({ baseline_id, run_id }) =>
      result(() => request(`/compare?a=${baseline_id}&b=${run_id}`)),
  );
  server.registerTool(
    "cancel_run",
    {
      description: "Cancel a queued or running evaluation.",
      inputSchema: { run_id: id },
    },
    ({ run_id }) => result(() => request(`/runs/${run_id}/cancel`, {})),
  );
  return server;
}

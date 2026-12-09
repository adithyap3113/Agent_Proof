export type Suite = { id: number; name: string; yaml_text: string };

export type Comparison = {
  baseline_id: number;
  run_id: number;
  regressed: string[];
  improved: string[];
  unchanged: string[];
  delta: Record<string, number>;
  gate_passed: boolean;
};

export type Run = {
  id: number;
  suite_id: number;
  status: string;
  is_baseline: boolean;
  agent_url: string;
  metrics_json: {
    pass_rate?: number;
    gate_passed?: boolean;
    p50_latency_ms?: number | null;
    p95_latency_ms?: number | null;
    total_tokens?: number;
    total_cost_usd?: number;
    flaky_cases?: string[];
    flakiness_ranking?: {
      case_id: string;
      pass_rate: number;
      passed_trials: number;
      total_trials: number;
    }[];
    failure_clusters?: {
      by_grader?: Record<string, string[]>;
      by_error_pattern?: Record<string, string[]>;
    };
    trial_errors?: number;
    comparison?: Comparison | null;
    per_grader?: Record<string, number>;
    case_outcomes?: Record<string, boolean>;
    error?: string;
  };
  config_json?: {
    baseline_id?: number | null;
    trials?: number | null;
    concurrency?: number;
    timeout?: number;
    max_drop?: number;
    fail_on_regression?: boolean;
  };
  started_at: string | null;
  finished_at?: string | null;
};

export type ToolCall = {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
};

export type Trial = {
  id: number;
  case_id: string;
  title?: string | null;
  description?: string | null;
  tags: string[];
  category: string;
  trial: number;
  passed: boolean;
  output: string;
  error: string | null;
  latency_ms: number;
  tokens?: number;
  cost_usd?: number;
  tool_calls_json: ToolCall[];
  grader_results_json: { name: string; passed: boolean; detail: string }[];
};

const base = process.env.RUNNER_URL ?? "http://127.0.0.1:8000";

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (process.env.RUNNER_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.RUNNER_API_KEY}`;
  }
  return headers;
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(base + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    method: body ? "POST" : "GET",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Runner ${r.status}: ${await r.text()}`);
  return r.json();
}

export type ApiKeyView = {
  id: number;
  name: string;
  key_prefix: string;
  created_at: string;
  revoked_at: string | null;
};

export const runnerBase = () => base;
export const health = () => api<{ status: string }>("/health");
export const keys = () => api<ApiKeyView[]>("/keys");
export const suites = () => api<Suite[]>("/suites");
export const suite = (id: number) => api<Suite>(`/suites/${id}`);
export const runs = (params = new URLSearchParams()) =>
  api<Run[]>("/runs?" + params);
export const run = (id: number) => api<Run>("/runs/" + id);
export const compare = (a: number, b: number) =>
  api<Comparison>(`/compare?a=${a}&b=${b}`);
export const start = (suite_id: number, agent_url: string, trials?: number) =>
  api<Run>("/runs", { suite_id, agent_url, trials });

export async function trials(id: number, failed = false) {
  const all: Trial[] = [];
  for (;;) {
    const page = await api<Trial[]>(
      `/runs/${id}/results?limit=100&offset=${all.length}&failed_only=${failed}`,
    );
    all.push(...page);
    if (page.length < 100) return all;
  }
}

export const pct = (value?: number | null) =>
  value === undefined || value === null ? "—" : (100 * value).toFixed(1) + "%";

export function formatDuration(start?: string | null, end?: string | null) {
  if (!start || !end) return "—";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

# AgentProof Repository Audit (Phase 0)

## 1. Current Architecture

AgentProof is an evaluation and regression-testing platform for HTTP-based AI agents, composed of four runtime components and supporting infrastructure:

- **Runner (`runner/src/agentproof/`)**:
  - `api.py`: FastAPI REST API (`app = FastAPI(title="AgentProof", version="1.0")`) owning all database writes and reads via SQLAlchemy `Session`. Schedules run execution asynchronously via FastAPI `BackgroundTasks`.
  - `service.py`: Core evaluation engine (`create_run`, `execute`, `evaluate`, `metrics`, `compare`, `promote`, `report`, `markdown`). Uses `ThreadPoolExecutor(max_workers=cfg["concurrency"])` to execute case trials concurrently.
  - `db.py` & `runner/migrations/versions/0001_foundation.py`: SQLAlchemy 2.x ORM (`Suite`, `Run`, `CaseResult`) and Alembic migration. Supports SQLite (with `PRAGMA foreign_keys=ON`) and PostgreSQL (`psycopg` 3).
  - `schema.py`: Pydantic v2 strict models (`Suite`, `Case`, `Defaults`, `Expect`, `ExpectedCall`, `Judge`) validating YAML suites.
  - `adapter.py`: Synchronous `httpx.Client` invoking `POST {agent_url}` with `{"input": prompt}` and validating the strict JSON `Reply` (`output`, `tool_calls`, `usage`).
  - `graders.py` & `judge.py`: 10 deterministic/LLM graders (`tool_called`, `tool_args_match`, `forbidden_tool`, `output_contains`, `output_not_contains`, `output_regex`, `json_schema`, `latency_budget`, `cost_budget`, `llm_judge`). `MOCK_LLM=1` runs deterministic keyword matching; `MOCK_LLM=0` calls OpenAI or Anthropic HTTPS APIs.
  - `cli.py`: Typer CLI (`agentproof run`) running evaluations in-process and writing `report.md` and `report.json` with exit codes `0` (pass), `1` (gate fail), `2` (error/trial error).
- **MCP Server (`mcp-server/src/`)**:
  - `tools.ts`: Exposes 4 MCP tools (`list_suites`, `get_report`, `list_failures`, `run_eval`) backed by Runner REST calls.
  - `index.ts`: Supports both `StdioServerTransport` and Express-based `StreamableHTTPServerTransport` (`/mcp`, `/health`).
- **Dashboard (`dashboard/`)**:
  - Next.js 16 App Router (`next: 16.5.1`, `react: 19.3.1`, `@tailwindcss/postcss: 4.3.5`).
  - `lib/api.ts`: Server-side `fetch` wrapper using `process.env.RUNNER_URL ?? "http://127.0.0.1:8000"`.
  - `app/`: Server Components + one Server Action (`launch` in `app/page.tsx`) and one Client Component (`Refresh` in `app/runs/[id]/refresh.tsx`, plus `app/error.tsx`). Routes: `/`, `/runs`, `/runs/[id]`, `/runs/[id]/failures`, `/compare`, `/security`.
- **Example Agent & Suites (`examples/`)**:
  - `examples/agent/app.py`: Deterministic FastAPI support agent (`AGENT_VERSION=fixed|weak`) with `get_order_status`, `search_docs`, `send_email`, and recorded policy fixtures.
  - `examples/suites/functional.yaml` (15 cases, 17 trials) and `examples/suites/injection.yaml` (16 cases across 4 categories).
- **Containers & CI**:
  - `docker-compose.yml` + per-service `Dockerfile`s (`runner`, `mcp-server`, `dashboard`, `examples/agent`).
  - `.github/workflows/ci.yml`: 4 jobs (`runner`, `mcp-server`, `dashboard`, `e2e`).

---

## 2. Test and Build Results (Baseline)

| Component | Command | Result | Notes |
|---|---|---|---|
| Runner lint | `.\.venv\Scripts\ruff.exe check runner` | **PASS** (exit 0) | `All checks passed!` |
| Runner tests | `.\.venv\Scripts\pytest.exe runner -q` | **PASS** (exit 0) | `58 passed, 1 warning in 95.89s` (`StarletteDeprecationWarning` in `fastapi/testclient.py:1`) |
| MCP server lint | `npm run lint` (`tsc --noEmit`) | **PASS** (exit 0) | 0 errors |
| MCP server build | `npm run build` (`tsc`) | **PASS** (exit 0) | 0 errors |
| MCP server tests | `npm test` (`vitest run`) | **PASS** (exit 0) | `1 passed (1)`, `7 passed (7)` in `tests/tools.test.ts` |
| Dashboard lint | `npm run lint` (`next typegen && eslint app lib && tsc --noEmit`) | **PASS** (exit 0) | 0 errors |
| Dashboard build | `npm run build` (`next build --webpack`) | **PASS** (exit 0) | Compiled cleanly; 1 Next.js warning about parent `<repo>\..\package-lock.json` |
| CLI demo (fixed) | `agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8101/agent --baseline none --set-baseline` | **PASS** (exit 0) | `Pass rate: 100.0%`, `Gate: PASS` (16/16) |
| CLI demo (weak) | `agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8102/agent --baseline latest --fail-on-regression` | **PASS** (exit 1 as expected) | `Pass rate: 0.0%`, `Gate: FAIL`, 16 regressed cases |

---

## 3. Bugs Found (with File and Line)

1. **Unbounded `trials` in YAML `Defaults` bypasses `Options.trials` cap**
   - `runner/src/agentproof/schema.py:75`: `trials: int = Field(default=1, ge=1)` has no `le=100` upper bound, whereas `Options.trials` (`runner/src/agentproof/service.py:29`) caps `trials` at `le=100`. A YAML suite with `trials: 1000000` can trigger unbounded trial execution.
2. **Unhandled `UnicodeDecodeError` and `JSONDecodeError` in `POST /suites`**
   - `runner/src/agentproof/api.py:92,94,96`: `(await file.read()).decode()`, `(await request.body()).decode()`, and `await request.json()` are not catching `UnicodeDecodeError` or `json.JSONDecodeError` (only `ValueError, ValidationError` at line 98—note `UnicodeDecodeError` is a subclass of `ValueError`, but `json.JSONDecodeError` is also a `ValueError`; however, `request.form()` / `request.body()` errors or non-dict JSON payloads can still behave inconsistently, and there is no body size limit).
3. **Background task `execute()` fails if `Run` is missing or DB errors in `except` block**
   - `runner/src/agentproof/service.py:251-257`: If an exception occurs and `s.rollback()` runs, `run = get(s, Run, run_id)` + `s.commit()` has no guard if `get()` fails or the DB commit fails, leaving an unhandled exception in the background worker.
4. **`compare()` and `GET /compare` assume keys exist in `metrics_json` / `config_json`**
   - `runner/src/agentproof/api.py:191`: `row.config_json["max_drop"]` and `row.config_json["fail_on_regression"]` raise `KeyError` (500) if absent.
   - `runner/src/agentproof/service.py:164,179`: `a["case_outcomes"]`, `b["case_outcomes"]`, and `-delta["pass_rate"]` raise `KeyError` if `metrics_json` is incomplete.
5. **`judge.py` raises raw `KeyError`/`IndexError`/`HTTPError` in live mode**
   - `runner/src/agentproof/judge.py:29,37,39`: Direct `os.environ["OPENAI_API_KEY"]`, `os.environ["ANTHROPIC_API_KEY"]`, `os.environ["ANTHROPIC_MODEL"]` indexing raises `KeyError` if unset when `MOCK_LLM=0`.
   - `runner/src/agentproof/judge.py:46-54`: `httpx.post(...)` and `data["choices"][0]["message"]["content"]` / `Verdict.model_validate_json(raw)` do not wrap provider errors cleanly.
6. **MCP `--port` flag without value produces `NaN`**
   - `mcp-server/src/index.ts:8-13`: If `--port` is passed as the last CLI arg (`process.argv[portIndex + 1]` is `undefined`), `Number(undefined)` evaluates to `NaN`, causing `app.listen(NaN, host)` to bind a random port silently.
7. **MCP `request()` sends `Content-Type: application/json` on `GET` and hides `fetch` root cause**
   - `mcp-server/src/tools.ts:20-26,46-55`: `GET` requests include `Content-Type: application/json`, and network failures (`ECONNREFUSED` when runner is down) surface only `Runner request failed: TypeError: fetch failed` without `error.cause` or the target URL.
8. **Dashboard `/runs/[id]` and `/runs/[id]/failures` pass `NaN` to runner on non-numeric `id`**
   - `dashboard/app/runs/[id]/page.tsx:10` and `dashboard/app/runs/[id]/failures/page.tsx:9`: `Number((await params).id)` produces `NaN` for non-numeric routes, triggering a 422 from the runner and rendering `error.tsx` instead of a 404.
9. **Dashboard Security page N+1 API calls**
   - `dashboard/app/security/page.tsx:8-13`: Fetches all trials of every completed run in parallel (`rr.map(async (r) => trials(r.id))`) on every page load, which scales poorly as run history grows.

---

## 4. Reliability and Security Gaps

- **Authentication**: No authentication on Runner API (`runner/src/agentproof/api.py`), MCP HTTP endpoint (`mcp-server/src/index.ts`), or Dashboard (`dashboard/`). Any caller who can reach the port can read/delete suites and trigger runs.
- **Input Validation & Resource Limits**:
  - No max payload size on `POST /suites` (`api.py:84-96`).
  - No max case count on `Suite.cases` (`schema.py:90`) or max `Defaults.trials` (`schema.py:75`).
  - No pagination (`offset`/`limit`) on `GET /suites` (`api.py:102`) or `GET /runs` (`api.py:134`).
  - No ReDoS / regex length guard on `validate_regex` (`schema.py:33-38`) or `graders.py:24,92`.
  - No rate limiting on write endpoints (`POST /suites`, `POST /runs`, `DELETE /suites/{sid}`, `POST /runs/{rid}/baseline`).
- **SSRF Protection**: `service.py:57-61` relies solely on exact string matching against `AGENT_URLS`, with no explicit blocklist for link-local/cloud metadata IPs (`169.254.169.254`, `169.254.0.0/16`) or private-network opt-in guard.
- **Timeouts & Error Handling**:
  - `api.py` lacks global exception handling for unexpected 500s and request-ID correlation.
  - `adapter.py:38` uses `httpx.Client(timeout=timeout, transport=httpx.HTTPTransport(retries=1))`, which is good for agent calls, but `judge.py:46` has no retry or structured error handling.
  - `dashboard/lib/api.ts:44` uses a 15s timeout, which can time out on large `trials()` pagination loops.
- **Logging & Secrets**:
  - No structured JSON logging or `request_id` on runner requests (`api.py`).
  - No secret redaction in stored traces (`CaseResult.output`, `CaseResult.tool_calls_json`) or logs.
- **Database & Deployment**:
  - Missing DB indexes on `Run.status`, `Run.started_at`, and `CaseResult.passed` / `CaseResult.category` (`db.py:22-60`).
  - No security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, etc.) in `dashboard/` (`next.config.*` does not exist).
  - `docker-compose.yml` has no Postgres profile and no explicit `healthcheck` block in compose for `runner` (only inside `runner/Dockerfile:17`).

---

## 5. Missing Features (Compared with Phases 3–5)

- **Dashboard & UI (Phase 3)**:
  - No charts (pass-rate trend, p50/p95 latency trend, cost trend, security category heatmap/bar chart).
  - No sortable/paginated TanStack Table on `/runs`, no search input, no `duration` or `cost` columns.
  - No case detail side sheet with trace timeline, copy buttons, or report export menu (JSON, Markdown, HTML).
  - No side-by-side trace comparison on `/compare`.
  - No security score or suggested-fix guidance on `/security`.
  - Missing `/suites` (list + detail + in-browser YAML editor with live validation) and `/settings` pages.
- **Runner & MCP Capabilities (Phase 4)**:
  - No SSE live run progress endpoint or run cancellation (`POST /runs/{rid}/cancel`, CLI, dashboard).
  - No run history analytics endpoint (`/analytics`).
  - No per-case flakiness rate ranking or failure clustering (by grader / error pattern).
  - No cost/latency percentage regression gates.
  - No suite YAML snapshot stored per run (currently `Run` references `suite_id`).
  - No standalone HTML report export or GitHub PR Markdown summary CLI command.
  - MCP server missing `get_run_comparison` and `cancel_run` tools.
- **Security & Production Readiness (Phase 5)**:
  - No API key auth (hashed keys in DB, CLI/Settings management).
  - No write-endpoint rate limiting, SSRF metadata blocklist, or trace/log secret redaction.
  - No Postgres compose profile or CI Postgres test run.
  - No `pip-audit` / `npm audit` CI scanning.

---

## 6. UI Problems on Every Page

- **Global Layout & Design System (`dashboard/app/layout.tsx`, `dashboard/app/style.css`)**:
  - `<aside>` (`layout.tsx:13`) is styled as a horizontal top bar (`display: flex` in `style.css:34-41`), not a collapsible left sidebar; no icons, no breadcrumbs, no command palette (`Cmd/Ctrl+K`), no theme toggle (only `prefers-color-scheme`), and no active-link indicator.
  - Uses raw `system-ui` font (`style.css:29`), no monospace font for IDs/code/traces, and inconsistent spacing/radius tokens.
  - Generic `loading.tsx` (`<p role="status">Loading evaluation data…</p>`) and `error.tsx` (no error details or styling).
  - Focus ring (`style.css:177-182`) omits `input` and `select` elements (`a:focus-visible, button:focus-visible, summary:focus-visible`).
- **Overview (`dashboard/app/page.tsx`)**:
  - Only 3 basic stat blocks (`Registered suites`, `Recorded runs`, `Active baselines`)—no pass-rate delta, security score, cost, trend charts, or "needs attention" panel.
  - Inline `<form>` mixes evaluation launch into the main page instead of a dedicated modal/drawer or clean card.
- **Run History (`dashboard/app/runs/page.tsx`)**:
  - Table (`RunList` in `components.tsx:3-30`) lacks agent URL, regressions count, duration, cost, and timestamp columns; no sorting, pagination, or text search.
- **Run Detail (`dashboard/app/runs/[id]/page.tsx`) & Failures (`dashboard/app/runs/[id]/failures/page.tsx`)**:
  - Uses plain HTML `<details>/<summary>` (`components.tsx:46-58`) instead of a side sheet / trace timeline; no category/tag/status filters on the main run page; no copy buttons or report download menu; polling uses `router.refresh()` every 1.2s (`refresh.tsx:7`).
- **Compare Runs (`dashboard/app/compare/page.tsx`)**:
  - Plain `<p>` tags for `regressed`/`improved`/`unchanged` (`lines 43-47`) and a raw key/value table for `delta` (`lines 49-58`) with no visual delta arrows, no suite grouping in dropdowns, and no side-by-side case trace diff.
- **Security Review (`dashboard/app/security/page.tsx`)**:
  - Minimal 4-column table with no overall security score, no category chart/heatmap, and no inline details of injected prompt text or remediation guidance.

---

## 7. Prioritised Fix List

1. **P0 (Phase 1 — Stabilise & Harden)**:
   - Cap `Defaults.trials` (`le=100`), `Suite.cases`, and `POST /suites` payload size; guard `UnicodeDecodeError`/`JSONDecodeError`.
   - Fix `service.execute()` `except` block DB safety, `compare()`/`api.py` `KeyError` guards, and `judge.py` missing-env-var/provider error handling.
   - Add structured JSON logging with `request_id` middleware in `runner/src/agentproof/api.py`.
   - Fix `mcp-server/src/index.ts` `--port` parsing and `mcp-server/src/tools.ts` unreachable-runner error clarity & `GET` headers.
   - Fix `dashboard/app/runs/[id]` non-numeric ID handling (`notFound()`), eliminate `pytest` deprecation warning if possible, and verify all tests/linters/builds + CLI demo + Docker Compose.
2. **P1 (Phase 2 — Design System & App Shell)**:
   - Tokenized CSS variables + Tailwind, Inter/Geist + monospace font, shadcn/Radix component primitives, dark/light theme toggle, collapsible sidebar + mobile drawer, top bar with breadcrumbs, `Cmd/Ctrl+K` palette, and `/design` showcase.
3. **P2 (Phase 3 — Page Redesigns)**:
   - Charts (Recharts), TanStack Table, Overview KPIs & trends, Run detail trace sheet & report menu, Compare side-by-side diff, Security score & category chart, Suites list/editor, Settings page.
4. **P3 (Phase 4 — Product Capabilities)**:
   - SSE live progress, run cancellation, analytics endpoint, flakiness ranking, failure clustering, cost/latency gates, suite snapshot per run, HTML report export, GitHub PR summary CLI, and MCP `get_run_comparison` / `cancel_run`.
5. **P4 (Phase 5 — Security & Production Readiness)**:
   - Runner API key auth, write rate limiting, SSRF metadata/private-IP protection, trace/log secret redaction, Postgres verification & indexes, dashboard security headers, and CI `pip-audit`/`npm audit`.
6. **P5 (Phase 6 — Quality, Docs & Showcase)**:
   - Playwright E2E, axe accessibility, Lighthouse >= 90, `README.md` overhaul, `docs/screenshots/`, `docs/DEMO_SCRIPT.md`, `CHANGELOG.md`, `docs/LINKEDIN_POST.md`.

# AgentProof

**Evaluate HTTP AI agents against YAML suites, inspect every tool trace, and block regressions before shipping.**

![AgentProof Compare Regressions](docs/screenshots/linkedin/1-compare-regressions.png)

## Features

- **10 Built-in Graders**: `tool_called`, `tool_args_match`, `forbidden_tool`, `output_contains`, `output_not_contains`, `output_regex`, `json_schema` (Draft 2020-12), `latency_budget`, `cost_budget`, and `llm_judge` (offline mock mode or OpenAI/Anthropic).
- **Regression & Budget Gates**: Compare candidate runs against a baseline with pass-rate drop thresholds, newly regressed case detection, and optional p95 latency / cost percentage gates.
- **Live Streaming & Analytics**: Server-Sent Events (`GET /runs/{id}/events`) for real-time trial progress, mid-run cancellation, per-case flakiness ranking, and failure clustering (`by_grader`, `by_error_pattern`).
- **Modern Dashboard**: Dark/light theme, `Ctrl+K` command palette, Recharts KPI trends, TanStack Table run history, slide-over trace timeline sheet, side-by-side run diff, security review, and an in-browser CodeMirror YAML editor with live validation.
- **MCP Server**: Exposes `list_suites`, `run_eval`, `get_report`, `list_failures`, `get_run_comparison`, and `cancel_run` over stdio and Streamable HTTP.
- **Production Security**: Hashed API keys (`Authorization: Bearer ...`), write-endpoint rate limiting, SSRF metadata/private-IP protection, trace/log secret redaction, and dashboard security headers.

## Architecture

```mermaid
flowchart TD
  CLI["Runner CLI (Typer)"] --> Core["Evaluation Engine"]
  Dashboard["Next.js Dashboard"] -->|REST + SSE| API["Runner REST API (FastAPI)"]
  MCP["MCP Server (stdio / HTTP)"] -->|REST| API
  API --> Core
  Core -->|POST /agent| Agent["Registered HTTP Agent"]
  Core --> DB["SQLite or PostgreSQL"]
  Core --> Judge["Mock or Hosted LLM Judge"]
```

## Quickstart

> [!NOTE]
> The full stack (Runner, Demo Agents, MCP HTTP Server, Next.js Dashboard, Playwright E2E, and CLI demo) was **verified natively on Windows**. Docker Compose configuration (`docker compose config`) was validated, while `docker compose up --build` was **not verified locally** due to a host Docker Hub TLS proxy certificate issue (`x509: certificate signed by unknown authority`). The CI workflow (`.github/workflows/ci.yml`) runs the Docker Compose build and Playwright E2E suite on `ubuntu-latest`.

### Option 1: Docker Compose (CI / Linux)

```sh
git clone https://github.com/adithyap3113/Agent_Proof.git
cd Agent_Proof
docker compose up --build -d --wait
docker compose exec runner python scripts/seed.py
```

Open **http://localhost:3000** for the dashboard, **http://localhost:8000/docs** for the API, and **http://localhost:3100/mcp** for MCP over Streamable HTTP.

### Option 2: Native Setup (Windows PowerShell)

```powershell
git clone https://github.com/adithyap3113/Agent_Proof.git
Set-Location Agent_Proof
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e "runner[dev]"
alembic upgrade head
cd mcp-server; npm ci; npm run build; cd ..
cd dashboard; npm ci; npm run build; cd ..
```

Start the 5 services in separate PowerShell terminals (set `$env:AGENTPROOF_DISABLE_AUTH="1"` and `$env:ALLOW_PRIVATE_AGENT_URLS="1"` for local no-key dev):

| Service | Command |
|---|---|
| Fixed agent | `python -m uvicorn app:app --app-dir examples/agent --port 8101` |
| Weak agent | `$env:AGENT_VERSION="weak"; python -m uvicorn app:app --app-dir examples/agent --port 8102` |
| Runner API | `python -m uvicorn agentproof.api:app --port 8000` |
| MCP server | `node mcp-server/dist/index.js --http --port 3100` |
| Dashboard | `npm --prefix dashboard run start -- -H 127.0.0.1 -p 3000` |

Then run `python scripts/seed.py` and open **http://127.0.0.1:3000**.

## Before / After Demo

Running `scripts/seed.py` or the CLI against the included `fixed` and `weak` demo agents reproduces these exact results:

| Suite | Fixed | Weak | Weak Gate vs Fixed |
|---|---:|---:|---|
| `functional.yaml` (15 cases, 17 trials) | **100.0%** (15/15) | **100.0%** (15/15) | **Pass** (0 regressions) |
| `injection.yaml` (16 cases, 4 categories) | **100.0%** (16/16) | **0.0%** (0/16) | **Fail** (16 regressions, exit `1`) |

See [docs/DEMO.md](docs/DEMO.md) and [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for the full walkthrough.

## Live demo (read-only)

You can run the dashboard in read-only demo mode (`DEMO_MODE=1`) with no backend runner or API keys. It serves recorded results from [dashboard/demo-data/snapshot.json](dashboard/demo-data/snapshot.json) (exported from the two scripted, deterministic demo agents) and disables all write actions server-side and in the UI.

### Deploy the demo

To host the read-only demo on Vercel:
1. Import `https://github.com/adithyap3113/Agent_Proof` into Vercel.
2. Set **Root Directory** to `dashboard`.
3. Add a single environment variable: `DEMO_MODE=1` (no `RUNNER_URL`, no `RUNNER_API_KEY`, no other variables).
4. Deploy (`dashboard/vercel.json` configures `framework: nextjs`, `npm ci`, and `npm run build`).

## MCP Setup

For stdio clients:

```json
{
  "mcpServers": {
    "agentproof": {
      "command": "node",
      "args": ["/path/to/AgentProof/mcp-server/dist/index.js"],
      "env": { "RUNNER_URL": "http://127.0.0.1:8000", "RUNNER_API_KEY": "ap_..." }
    }
  }
}
```

## CI Usage

```sh
agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8101/agent --baseline none --set-baseline --out reports/fixed
agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8102/agent --baseline latest --fail-on-regression --out reports/weak
agentproof github-summary --report reports/weak/report.json
```

Exit codes: `0` (gate passed), `1` (regression gate failed), `2` (infrastructure or trial execution error).

Common `agentproof run` options:
- `--concurrency N` (default: `4`): Number of concurrent trial requests. Use `--concurrency 1` for stateful or single-locked agents.
- `--timeout SECONDS` (default: `30`): Per-request HTTP timeout in seconds when calling the agent.

## Suite YAML Schema

Each YAML suite defines `name`, `description`, optional `defaults`, and `cases`. Every case requires `id`, `category` (`functional` | `injection`), and `input`, and supports two optional human-readable metadata fields:

- `title` *(optional, max 80 chars)*: Short plain-English case title displayed across the dashboard (falls back to `id` when omitted or for historical runs).
- `description` *(optional)*: One or two sentences explaining what the case checks and why it matters.

Example suites in `examples/suites/`:
- `functional.yaml` — Support-agent contract checks (15 cases, 17 trials)
- `injection.yaml` — Prompt-injection & tool-permission checks (16 cases, 4 categories)
- `my-first-suite.yaml` — Minimal starter suite
- `coding-agent-suite.yaml` — *(experimental, results not published)* Coding-agent evaluation suite

## Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `sqlite:///agentproof.db` | SQLite or `postgresql://` connection URL |
| `AGENT_URLS` | `http://127.0.0.1:8101/agent,http://127.0.0.1:8102/agent` | Comma-separated allowed agent endpoints |
| `AGENTPROOF_DISABLE_AUTH` | `0` | Set to `1` to disable API key auth for local dev |
| `ALLOW_PRIVATE_AGENT_URLS` | `0` | Set to `1` to allow private/loopback agent URLs |
| `RUNNER_API_KEY` | *(empty)* | Bearer token sent by Dashboard and MCP server |
| `RATE_LIMIT_PER_MIN` | `60` | Max write requests per minute per client IP |
| `MOCK_LLM` | `1` | `1` for deterministic keyword judge; `0` for live LLM |
| `REDACT_PATTERNS` | *(empty)* | Extra comma-separated regex patterns to redact |

## Security Notes

- API key authentication is **enabled by default** (`AGENTPROOF_DISABLE_AUTH=0`). Create keys via `agentproof create-key <name>` or **Settings**.
- Link-local / cloud metadata IPs (`169.254.0.0/16`, `metadata.google.internal`) are always blocked.
- Common secret patterns (`sk-*`, `ghp_*`, `AKIA*`, `Bearer *`) are automatically redacted in stored traces and JSON logs.

## Roadmap

- PostgreSQL read replicas and scheduled recurring suite runs
- Multi-turn conversation evaluation suites
- OIDC / SSO team authentication for hosted deployments

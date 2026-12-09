# Changelog

All notable changes to AgentProof are documented in this file.

## [0.2.0] - 2026-12-08

### Added
- **Phase 1 (Stabilise & Harden)**:
  - Enforced 1 MiB payload cap (`413`) on `POST /suites` and `load_yaml`, `le=100` cap on `Defaults.trials`, `max_length=500` on `Suite.cases`, and `500`-char cap on regex patterns.
  - Added structured JSON request logging with `X-Request-ID` correlation header and global 500 error handler.
  - Improved MCP server `--port` validation and unreachable-runner error messages; fixed dashboard non-numeric run ID `404` handling and `next.config.ts` `outputFileTracingRoot`.
- **Phase 2 (Design System & App Shell)**:
  - Dark-first + light-mode design token system (`Inter` + `JetBrains Mono`), 20 reusable UI primitives in `dashboard/components/ui/`, collapsible sidebar + mobile drawer, `Ctrl+K` command palette (`cmdk`), no-flash theme persistence, and dev-only `/design` showcase.
- **Phase 3 (Page Redesigns)**:
  - Recharts trend charts & 6 KPI cards on Overview (`/`), TanStack Table with URL-persisted filters on `/runs`, case trace side sheet & report export menu on `/runs/[id]`, side-by-side trace diff on `/compare`, security score & category chart on `/security`, CodeMirror YAML editor with live validation on `/suites`, and `/settings`.
- **Phase 4 (Runner & MCP Product Capabilities)**:
  - Live SSE run progress (`GET /runs/{rid}/events`) + run cancellation (`POST /runs/{rid}/cancel`, CLI `cancel`, dashboard Cancel button).
  - Run history analytics (`GET /analytics`), per-case flakiness ranking, failure clustering (`by_grader`, `by_error_pattern`), cost/latency percentage regression gates, per-run `suite_yaml` snapshots (`0002_phase4.py`), standalone HTML report export, CLI `github-summary`, and MCP `get_run_comparison` / `cancel_run` tools.
- **Phase 5 (Security & Production Readiness)**:
  - Hashed API key auth (`ApiKey` table in `0003_phase5.py`, `create-key`/`list-keys`/`revoke-key` CLI, `/keys` API, `/settings` UI), write-endpoint rate limiting (`429`), SSRF protection (blocking metadata/private IPs unless `ALLOW_PRIVATE_AGENT_URLS=1`), secret redaction in traces/logs, query indexes, list pagination, dashboard security headers, Postgres compose profile, and CI `pip-audit` + `npm audit`.
- **Phase 6 (Quality, Docs & Showcase)**:
  - Playwright E2E + `@axe-core/playwright` accessibility suite in `dashboard/tests/e2e.spec.ts` wired into CI, overhauled `README.md`, `docs/DEMO_SCRIPT.md`, `docs/LINKEDIN_POST.md`, and `docs/screenshots/`.

## [0.1.0] - 2026-12-07
- Initial release: FastAPI/SQLAlchemy/Typer runner, 10 graders, MCP server, Next.js dashboard, demo agents, and Docker Compose setup.

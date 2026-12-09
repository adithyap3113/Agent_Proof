# Phase 1 decisions

- Use a Python src layout and root Alembic configuration. Install the runner in editable mode for development. Keep later-phase directories empty until their respective gates open.
- Suite name, description, case id, category and input are required. Unknown fields fail validation. Defaults can supply trials, tags and expectations. Cases override individual expectation fields and replace lists. Default trials is one.
- Expected calls form a list under expect.tool_calls. Its sibling ordered defaults to false. Extra observed calls and extra arguments are allowed. Each expected call needs a distinct observed call. Ordered matching requires a subsequence. Single-key contains and regex objects denote string matchers. Other values use exact JSON representation.
- Text matching is case-sensitive, regex uses search, and budgets include equality. Output containment fields are lists of strings. Output regex is a single pattern. JSON Schema uses Draft 2020-12 and an offline registry.
- Strict adapter responses require output, tool_calls and usage. Each tool call has a JSON result. HTTPX applies a 30-second timeout to network operations and retries connection establishment once. Elapsed time includes retries. A read timeout or HTTP status failure ends the request.
- Use integer database identifiers and UTC timestamps. A partial unique index enforces one baseline per suite. Case trials have a unique composite key. SQLite connections enable foreign keys. PostgreSQL URLs use psycopg 3. Live database verification in this phase covers SQLite.
- Only dependencies used in this phase are installed. The suite accepts the future judge configuration so YAML remains compatible across phases.

## Phases 2–7

- Use a per-run worker pool, with database writes owned by one transaction in the runner. The API returns 202 before scheduling execution. Run failures, trial execution errors, and regression failures have separate status/report fields. The local web service uses a single process and an in-memory background task. A process interruption may leave a queued or running row. Start a fresh run after a restart.
- Snapshot the baseline ID at submission. A pass-rate drop equal to the threshold passes that threshold. Run comparison uses case outcomes; grader rates count completed grader observations. Tool-call accuracy counts expected-call cases across all their trials. Latency percentiles use nearest rank on measured agent responses. USD and token totals are agent-reported.
- The CLI and dashboard default to the active baseline. Failed trial execution makes the CLI exit 2. A regression-only failure exits 1. A completed run with ordinary grader failures can be deliberately selected as a reference.
- Use the providers' HTTPS APIs with strict response validation. The default judge is deterministic. Live provider billing, credentials and model access depend on the user's account.
- Exact endpoint registration limits the network scope of the runner. Compose binds published ports to the local host. Its fixed and weak agent instances share the same Dockerfile. The dashboard reads and writes through the runner API, including its server-side form action.
- The security demo uses named fixtures with pre-recorded policy outcomes, including a fabricated canary and simulated action traces. Its 16 cases exercise regression reporting. It does not include transferable attack prompts. The Security review groups failures by case tags.
- The stdio and Streamable HTTP transports share one tool implementation. The HTTP transport is stateless. Pagination in MCP and the dashboard follows the REST results endpoint.
- Publish complete project source with npm lockfiles; omit dependencies, credentials, local databases and build caches. Runtime setup and verification are documented in README.md and docs/DEMO.md.

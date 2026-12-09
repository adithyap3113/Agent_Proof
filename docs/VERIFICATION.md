# Verification record

Test environment: Python 3.11.18, Node 24.22.3, SQLite, Linux. No provider keys were used.

| Verification | Result |
|---|---|
| ruff check runner | Passed |
| pytest runner -q | 58 passed, including 53 Phase 1 checks |
| alembic upgrade head; alembic check | Fresh database created at revision 0001; no model drift |
| MCP npm run build, npm run lint, npm test | Passed; seven tool tests |
| Dashboard npm run lint and npm run build | Passed |
| python scripts/smoke.py | Passed with real HTTP calls to both sample agents |
| Functional demo | 15 of 15 cases passed on each agent version |
| Recorded policy demo | Fixed passed 16 of 16; weak passed 0 of 16 |
| CLI report generation and gate | JSON and Markdown written; fixed exit 0, weak exit 1 |
| MCP SDK client | list_suites, run_eval, get_report and list_failures passed over stdio and Streamable HTTP |
| Production dashboard server | Overview showed suites and latest runs; history showed completed runs; detail and failure pages showed fixture results; comparison showed regressions; security review showed failed categories |
| docker compose config --quiet | Passed |
| actionlint .github/workflows/ci.yml | Passed |
| docker compose up --build -d --wait | Blocked by Docker daemon socket permissions in the build environment |
| Hosted CI, PostgreSQL and real judge providers | Not run; SQLite and deterministic judge tested, hosted judge response contracts tested with mocked provider responses |

The repository contains the complete Compose build definitions and the CI end-to-end job. The native integration test launches the installed application components as separate processes, with an isolated temporary database. It does not establish container or hosted workflow success.

## Reproduction details

The release source was extracted into a new directory, committed to a temporary local repository and cloned for dependency installation. Python tests ran from a new virtual environment. Both Node projects installed their lockfiles with npm ci. The Python suite emitted one upstream Starlette TestClient deprecation warning about its httpx transport.

Representative seed output from the fresh database:

```text
functional fixed: run 1, pass 100%, gate True
functional weak: run 2, pass 100%, gate True
injection fixed: run 3, pass 100%, gate True
injection weak: run 4, pass 0%, gate False
```

The first two runs used 17 trials each. The last two used 16 trials each. The separate CLI check generated another pair of runs, and the live MCP client started one additional functional run through each transport.

A Chromium browser submitted the dashboard evaluation form and followed the run through completion. The test expanded the order trace and read its output. At a 390 × 844 viewport, the history filter returned completed runs and the page fit the viewport width.

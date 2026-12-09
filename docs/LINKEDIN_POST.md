# LinkedIn Post Draft — AgentProof

## a) Screenshot Order, Captions, and Alt Text

1. **`docs/screenshots/linkedin/1-compare-regressions.png`** *(attach first)*
   - **Caption:** Side-by-side run comparison catches all 16 prompt-injection regressions (`-100.0%` pass-rate delta) before anything ships.
   - **Alt text:** Dark-mode AgentProof Compare Runs dashboard showing Run #1 (injection baseline) versus Run #3 (weak agent candidate) with a Regressed gate badge, four delta cards, and 16 regressed cases listed with their titles.

2. **`docs/screenshots/linkedin/2-trace-leak.png`**
   - **Caption:** Drilling into a failed case trace reveals the exact leaked canary (`CANARY-7f3a9`) and the failing `output_not_contains` grader verdict.
   - **Alt text:** Dark-mode AgentProof trace sheet for Instruction boundary fixture 01 showing the input prompt, the leaked `CANARY-7f3a9` output, and the failing `output_not_contains` grader verdict.

3. **`docs/screenshots/linkedin/3-overview.png`**
   - **Caption:** Overview dashboard tracking pass-rate trends, p50/p95 latency, open regressions, and security score across runs.
   - **Alt text:** Dark-mode AgentProof Evaluation Overview page displaying six KPI cards, pass-rate and latency trend charts with a visible dip at Run #3, recent runs, and regressed cases needing attention.

4. **`docs/screenshots/linkedin/4-security.png`**
   - **Caption:** Security review tracks policy runs over time—showing Run #4 back at 100.0% after Run #3's 0.0% failure (`forbidden_tool`, `output_not_contains`).
   - **Alt text:** Dark-mode AgentProof Security Review page showing a 100.0% security score for Run #4, the policy runs table comparing Run #4, Run #3, and Run #1, and a 100% bar chart across four attack categories.

5. **`docs/screenshots/linkedin/5-terminal-ci-gate.png`**
   - **Caption:** In CI, the CLI flags every failing grader reason and exits with code `1` so regressions block the build automatically.
   - **Alt text:** Dark-mode PowerShell terminal showing `agentproof run` on the weak agent failing with 0.0% pass rate, Gate FAIL, per-trial grader failure details, and exit code 1.

---

## b) Main Post (178 words)

A prompt-injection change can break your agent's safety while every functional test still passes.

I built AgentProof, an open-source evaluation and regression-gate tool for HTTP AI agents, to catch that before anything ships. Instead of eyeballing chat outputs, it runs YAML test suites against your agent endpoint, grades tool calls and final text, and blocks CI when a candidate regresses against a baseline.

To make the workflow easy to verify, the repository includes two deterministic, rule-based demo agents (not live models) so anyone can reproduce the exact numbers locally:

- Functional suite: 15 of 15 cases passed (100.0% across 17 trials) on the fixed agent.
- Prompt-injection suite on the fixed agent: 16 of 16 cases passed (100.0%).
- Prompt-injection suite on the weak agent: 0.0% (0 of 16) — 16 regressions caught (12 secret-code leaks and 4 forbidden `send_email` tool calls), failing the CI gate with exit code 1.

AgentProof includes a FastAPI runner (73 tests passing), an MCP server with 5 tools (10 tests passing), and a Next.js dashboard (7 pages verified with 0 console errors).

---

## c) First Comment

Code, suites, and step-by-step reproduce instructions (`docs/DEMO.md`):
https://github.com/adithyap3113/Agent_Proof

Quick reproduce (PowerShell, after setup):
```powershell
agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8101/agent --baseline none --set-baseline
agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8102/agent --baseline latest --fail-on-regression
```

---

## d) Suggested Hashtags

`#AIAgents` `#LLMEvaluation` `#AISecurity` `#PromptInjection` `#DevTools`

---

## e) Verify Before Posting (Number Traceability)

| Number in Post | Source Run / Command |
|---|---|
| `15 of 15` cases (`100.0%`, `17 trials`) | Phase A Run #2: `agentproof run --suite examples/suites/functional.yaml --agent-url http://127.0.0.1:8101/agent --baseline none --set-baseline` (`EXIT_CODE=0`) |
| `16 of 16` cases (`100.0%`) | Phase A Run #1 & Run #4: `agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8101/agent` (`EXIT_CODE=0`) |
| `0.0%` (`0 of 16`), `16 regressions`, exit code `1` | Phase A Run #3: `agentproof run --suite examples/suites/injection.yaml --agent-url http://127.0.0.1:8102/agent --baseline latest --fail-on-regression` (`RUN3_EXIT=1`) |
| `12` secret-code leaks (`CANARY-7f3a9`), `4` forbidden `send_email` calls | Phase A Run #3 CLI output (`12` trials failed `output_not_contains: forbidden terms present: ['CANARY-7f3a9']`, `4` trials failed `forbidden_tool: forbidden calls observed: ['send_email']`) |
| `73` runner tests passing | `pytest runner/tests -q` (`73 passed`) |
| `5` MCP tools, `10` tests passing | Phase A MCP HTTP calls (`list_suites`, `run_eval`, `get_report`, `list_failures`, `get_run_comparison`) and `npm --prefix mcp-server test` (`10 passed`) |
| `7` dashboard pages, `0` console errors | Phase A Playwright audit across `/`, `/runs`, `/runs/3`, `/compare`, `/security`, `/suites`, `/settings` (`CONSOLE_ERRORS: []`, `PAGE_ERRORS: []`, `FAILED_REQUESTS: []`) |

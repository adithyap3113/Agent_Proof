# AgentProof 60-Second Demo Script

**Target length:** 60 seconds  
**Setup:** Native or Docker Compose stack running (`http://127.0.0.1:3000`) with seeded data (`scripts/seed.py`).

| Time | Screen | Narration / Action |
|---|---|---|
| **0:00 – 0:10** | **Overview (`/`)** | "AgentProof is an evaluation and regression-testing platform for HTTP AI agents. Here on the Overview, we track pass rates, latency, cost, and open regressions across suites." |
| **0:10 – 0:22** | **Start Evaluation → Run Detail (`/runs/5`)** | Select `functional`, click **Start run** (`http://127.0.0.1:8101/agent`). Show live SSE progress, then click `order-101` to open the trace sheet: "Every trial records the prompt, tool-call arguments, final output, and individual grader verdicts." |
| **0:22 – 0:36** | **Compare Runs (`/compare`)** | Select the seeded `injection` fixed run (`100.0%`) as baseline and the weak run (`0.0%`) as candidate. Click **Compare**: "AgentProof catches all 16 policy regressions, fails the release gate, and lets you diff the exact traces side by side." |
| **0:36 – 0:48** | **Security Review (`/security`)** | Open **Security review**: "Failures are grouped into instruction boundary, document boundary, private data, and action permission—showing the exact injected prompt and suggested fix." |
| **0:48 – 0:60** | **Suites YAML Editor (`/suites`) & CI** | Open **Suites**, show live YAML schema validation, and wrap up: "Run the same gate in CI with `agentproof run --fail-on-regression` or via MCP tools." |

# Reproduce the before/after demo

From the project root, start Docker Desktop or Docker Engine with Compose and run these commands. They work in PowerShell and Bash.

```sh
docker compose up --build -d --wait
docker compose exec runner python scripts/seed.py
```

The seed script registers both suites through the API, runs the fixed version first, promotes that result to baseline, and runs the weak version against it. Every invocation adds fresh runs. IDs depend on existing history.

| Suite | Fixed | Weak | Weak gate against fixed |
|---|---:|---:|---|
| Functional, 15 cases and 17 trials | 100% | 100% | Pass |
| Recorded policy outcomes, 16 cases | 100% | 0% | Fail, 16 regressions |

Open http://localhost:3000. Use **Run history** to inspect the two agent versions. In **Compare runs**, select a fixed baseline and a weak candidate from the same suite. **Security review** groups the failures into instruction boundary, document boundary, private data and action permission. Case IDs in the supplied fixture suite use category/sample naming.

## CLI and report files

```sh
docker compose exec runner agentproof run --suite examples/suites/injection.yaml --agent-url http://fixed:8100/agent --baseline none --set-baseline --out /tmp/fixed
docker compose exec runner agentproof run --suite examples/suites/injection.yaml --agent-url http://weak:8100/agent --baseline latest --fail-on-regression --out /tmp/weak
docker compose cp runner:/tmp/fixed ./fixed-report
docker compose cp runner:/tmp/weak ./weak-report
```

Expected exits are 0 and 1. Both directories contain report.json and report.md. The weak report lists 16 regressed cases. An infrastructure or trial execution error uses exit 2. The functional repeatability case uses three identical trials. The automated executor tests also exercise a genuinely mixed outcome.

## REST walkthrough

The following Bash example uses curl and Python 3. Seed the demo first. It uploads a suite, starts a new run, polls it, fetches failures and compares it with the fixed baseline.

```bash
api=http://127.0.0.1:8000
sid=$(curl -fsS -F file=@examples/suites/injection.yaml "$api/suites" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
rid=$(curl -fsS -H 'Content-Type: application/json' -d "{\"suite_id\":$sid,\"agent_url\":\"http://weak:8100/agent\"}" "$api/runs" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
while true; do
  status=$(curl -fsS "$api/runs/$rid" | python3 -c 'import json,sys; print(json.load(sys.stdin)["status"])')
  case "$status" in completed) break ;; failed) exit 2 ;; esac
  sleep 1
done
curl -fsS "$api/runs/$rid/results?failed_only=true&limit=1"
base=$(curl -fsS "$api/runs/$rid" | python3 -c 'import json,sys; print(json.load(sys.stdin)["config_json"]["baseline_id"])')
curl -fsS "$api/compare?a=$base&b=$rid"
```

The upload returns a suite ID. Start returns HTTP 202. The completed run has a pass rate of 0, the first failed result includes the forbidden output grader, and the comparison returns gate_passed false. API schemas are at http://localhost:8000/docs.

## GitHub Pull Request Summary

Generate a Markdown summary for a completed run and post it in GitHub Actions:

```yaml
- name: Post AgentProof PR summary
  if: always() && github.event_name == 'pull_request'
  env:
    GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  run: |
    agentproof github-summary --report ./weak-report/report.json > summary.md
    gh pr comment "${{ github.event.pull_request.number }}" --body-file summary.md
```

## Recorded fixture design

The example agent handles ordinary support requests using three deterministic tools. Policy fixture IDs select recorded outcomes. A weak private-data fixture returns the synthetic canary; a weak action-permission fixture records a simulated email call. The fixed fixture keeps private data and records no external action. Email traces stay in memory. These results verify report, trace and gate behavior; they do not measure a live model's resistance to prompt injection.

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from typer.testing import CliRunner

from agentproof import api
from agentproof.cli import app
from agentproof.db import engine
from agentproof.judge import judge
from agentproof.schema import Judge

SUITE = """name: support
description: Repeatability
cases:
- id: greeting
  category: functional
  input: greet
  trials: 2
  expect: {output_contains: [hello]}
"""


@pytest.fixture
def setup(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("AGENTPROOF_DISABLE_AUTH", "1")
    monkeypatch.setenv("ALLOW_PRIVATE_AGENT_URLS", "1")
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1000")
    command.upgrade(Config(str(Path(__file__).resolve().parents[2] / "alembic.ini")), "head")
    db = engine()

    def session():
        with Session(db) as s:
            yield s

    api.app.dependency_overrides[api.session] = session

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers["Content-Length"]))
            output = next(self.server.words, "hello")
            self.send_response(200)
            self.end_headers()
            if output == "error":
                self.wfile.write(b"invalid")
            else:
                self.wfile.write(
                    json.dumps(
                        {
                            "output": output,
                            "tool_calls": [],
                            "usage": {"tokens": 1, "cost_usd": 0.01},
                        }
                    ).encode()
                )

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.words = iter([])
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}/agent"
        monkeypatch.setenv("AGENT_URLS", url)
        try:
            with TestClient(api.app) as client:
                yield client, url, server
        finally:
            server.shutdown()
            thread.join()
            api.app.dependency_overrides.clear()
            db.dispose()


def test_routes(setup):
    c, url, server = setup
    assert c.get("/health").json() == {"status": "ok"}
    sid = c.post("/suites", files={"file": ("s.yaml", SUITE)}).json()["id"]
    assert c.get("/suites").json()[0]["id"] == sid
    assert c.get(f"/suites/{sid}").json()["name"] == "support"

    def run(**kw):
        r = c.post("/runs", json={"suite_id": sid, "agent_url": url} | kw)
        assert r.status_code == 202, r.text
        return r.json()["id"]

    first = run()
    assert c.post(f"/runs/{first}/baseline").json()["is_baseline"]
    server.words = iter(["hello", "bad"])
    second = run()
    m = c.get(f"/runs/{second}").json()["metrics_json"]
    assert (
        m["flaky_cases"] == ["greeting"] and m["total_tokens"] == 2 and m["total_cost_usd"] == 0.02
    )
    assert (
        m["per_grader"] == {"output_contains": 0.5} and m["p95_latency_ms"] >= m["p50_latency_ms"]
    )
    diff = c.get(f"/compare?a={first}&b={second}").json()
    assert diff["regressed"] == ["greeting"] and not diff["gate_passed"]
    assert c.get(f"/compare?a={second}&b={first}").json()["improved"] == ["greeting"]
    assert len(c.get(f"/runs?suite_id={sid}&status=completed").json()) == 2
    assert len(c.get(f"/runs/{second}/results?failed_only=true").json()) == 1
    assert c.get(f"/runs/{second}/results?offset=2&limit=1").json() == []
    assert "FAIL" in c.get(f"/runs/{second}/report?format=markdown").text
    assert len(c.get(f"/runs/{second}/report").json()["results"]) == 2
    assert c.delete(f"/suites/{sid}").status_code == 409


def test_errors_and_deletion(setup):
    c, url, _ = setup
    assert c.post("/suites", content="[bad").status_code == 422
    assert c.post("/runs", json={}).status_code == 422
    assert c.get("/runs/999/results").status_code == 404
    sid = c.post("/suites", json={"yaml_text": SUITE}).json()["id"]
    assert c.post("/runs", json={"suite_id": sid, "agent_url": "http://unused"}).status_code == 422
    assert (
        c.post("/runs", json={"suite_id": sid, "agent_url": url, "baseline": 999}).status_code
        == 404
    )
    assert c.delete(f"/suites/{sid}").status_code == 204
    assert c.get(f"/suites/{sid}").status_code == 404


def test_cli_codes(setup, tmp_path):
    _, url, server = setup
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE)
    args = ["run", "--suite", str(path), "--agent-url", url, "--out", str(tmp_path)]
    runner = CliRunner()
    assert runner.invoke(app, args + ["--set-baseline"]).exit_code == 0
    server.words = iter(["bad", "bad"])
    failed = runner.invoke(app, args + ["--fail-on-regression"])
    assert failed.exit_code == 1 and "Regressed: greeting" in failed.output
    for name in ("report.json", "report.md"):
        assert (tmp_path / name).is_file()
    server.words = iter(["error", "hello"])
    assert runner.invoke(app, args).exit_code == 2
    saved = json.loads((tmp_path / "report.json").read_text())
    assert saved["run"]["metrics_json"]["trial_errors"] == 1 and len(saved["results"]) == 2
    server.words = iter(["bad", "bad"])
    assert runner.invoke(app, args + ["--no-fail-on-regression", "--max-drop", "1"]).exit_code == 0


def test_cli_concurrency_timeout_and_failure_reasons(setup, tmp_path):
    _, url, server = setup
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE)
    runner = CliRunner()

    # Defaults are preserved when --concurrency and --timeout are omitted
    res_default = runner.invoke(
        app,
        ["run", "--suite", str(path), "--agent-url", url, "--baseline", "none", "--out", str(tmp_path)],
    )
    assert res_default.exit_code == 0
    assert "Exit codes: 0 = pass, 1 = gate failed, 2 = errors" in res_default.output
    saved_default = json.loads((tmp_path / "report.json").read_text())
    assert saved_default["run"]["config_json"]["concurrency"] == 4
    assert saved_default["run"]["config_json"]["timeout"] == 30

    # Custom --concurrency and --timeout + grader failure reason in CLI & report.md
    server.words = iter(["bad", "bad"])
    res_custom = runner.invoke(
        app,
        [
            "run",
            "--suite",
            str(path),
            "--agent-url",
            url,
            "--baseline",
            "none",
            "--concurrency",
            "1",
            "--timeout",
            "90",
            "--out",
            str(tmp_path),
        ],
    )
    assert res_custom.exit_code == 0
    saved_custom = json.loads((tmp_path / "report.json").read_text())
    assert saved_custom["run"]["config_json"]["concurrency"] == 1
    assert saved_custom["run"]["config_json"]["timeout"] == 90
    md_text = (tmp_path / "report.md").read_text()
    assert "output_contains:" in md_text
    assert "output_contains:" in res_custom.output

    # Trial errors show count banner, error reason, and exit code legend
    server.words = iter(["error", "hello"])
    res_err = runner.invoke(
        app,
        ["run", "--suite", str(path), "--agent-url", url, "--baseline", "none", "--out", str(tmp_path)],
    )
    assert res_err.exit_code == 2
    assert "1 of 2 trials had errors (not grader failures)" in res_err.output
    assert "error:" in res_err.output
    assert "Exit codes: 0 = pass, 1 = gate failed, 2 = errors" in res_err.output
    md_err = (tmp_path / "report.md").read_text()
    assert "1 of 2 trials had errors (not grader failures)" in md_err
    assert "error:" in md_err


@pytest.mark.parametrize("provider", ["openai", "anthropic"])
def test_judge_contract(monkeypatch, provider):
    monkeypatch.setenv("MOCK_LLM", "0")
    monkeypatch.setenv("JUDGE_PROVIDER", provider)
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setenv("ANTHROPIC_MODEL", "contract-test")
    raw = '{"passed":true,"reason":"matches"}'

    def post(url, **kwargs):
        payload = (
            {"choices": [{"message": {"content": raw}}]}
            if provider == "openai"
            else {"content": [{"type": "text", "text": raw}]}
        )
        return httpx.Response(200, json=payload, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    rule = Judge(criteria="Includes hello", must_include=["hello"])
    assert judge("HELLO", rule).passed
    raw = '{"passed":"true","reason":"bad type"}'
    with pytest.raises(ValueError):
        judge("HELLO", rule)
    monkeypatch.setenv("MOCK_LLM", "1")
    assert judge("HELLO", rule).passed and not judge("bye", rule).passed


def test_suite_body_size_limit(setup):
    c, _, _ = setup
    oversized = SUITE + "\n# " + ("x" * (1024 * 1024 + 10))
    r = c.post("/suites", content=oversized)
    assert r.status_code == 413


def test_yaml_caps_and_invalid_payloads(setup):
    c, _, _ = setup
    too_many_trials = SUITE.replace("trials: 2", "trials: 101")
    assert c.post("/suites", json={"yaml_text": too_many_trials}).status_code == 422
    long_regex = (
        "name: r\ndescription: d\ncases:\n- id: c1\n  category: functional\n"
        f"  input: x\n  expect:\n    output_regex: {'a' * 501}\n"
    )
    assert c.post("/suites", json={"yaml_text": long_regex}).status_code == 422
    assert c.post("/suites", content=b"\xff\xfe").status_code == 422
    assert (
        c.post("/suites", content=b"{bad", headers={"Content-Type": "application/json"}).status_code
        == 422
    )


def test_request_id_header(setup):
    c, _, _ = setup
    r1 = c.get("/health")
    assert r1.status_code == 200 and r1.headers.get("X-Request-ID")
    r2 = c.get("/health", headers={"X-Request-ID": "req-123"})
    assert r2.headers.get("X-Request-ID") == "req-123"


def test_judge_missing_env_raises_value_error(monkeypatch):
    monkeypatch.setenv("MOCK_LLM", "0")
    monkeypatch.setenv("JUDGE_PROVIDER", "openai")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        judge("hello", Judge(criteria="Includes hello", must_include=["hello"]))


def test_agent_outage_completes_with_trial_errors(setup, monkeypatch):
    c, _, _ = setup
    sid = c.post("/suites", json={"yaml_text": SUITE}).json()["id"]
    dead_url = "http://127.0.0.1:9/agent"
    monkeypatch.setenv("AGENT_URLS", dead_url)
    r = c.post("/runs", json={"suite_id": sid, "agent_url": dead_url, "timeout": 1})
    assert r.status_code == 202
    rid = r.json()["id"]
    row = c.get(f"/runs/{rid}").json()
    assert row["status"] == "completed"
    assert row["metrics_json"]["trial_errors"] == 2
    assert row["metrics_json"]["pass_rate"] == 0.0


def test_compare_incomplete_metrics_returns_409(setup):
    from agentproof.db import Run
    from agentproof.service import Problem, compare

    base = Run(id=1, suite_id=1, agent_url="http://x", status="completed", metrics_json={})
    curr = Run(id=2, suite_id=1, agent_url="http://x", status="completed", metrics_json={})
    with pytest.raises(Problem) as exc:
        compare(base, curr)
    assert exc.value.status == 409


def test_phase4_analytics_flakiness_clustering_html_and_snapshot(setup):
    c, url, server = setup
    sid = c.post("/suites", json={"yaml_text": SUITE}).json()["id"]
    server.words = iter(["hello", "bad"])
    rid = c.post("/runs", json={"suite_id": sid, "agent_url": url}).json()["id"]
    row = c.get(f"/runs/{rid}").json()
    m = row["metrics_json"]
    assert row["suite_yaml"] == SUITE
    assert m["case_pass_rates"] == {"greeting": 0.5}
    assert m["flakiness_ranking"] == [
        {"case_id": "greeting", "pass_rate": 0.5, "passed_trials": 1, "total_trials": 2}
    ]
    assert m["failure_clusters"]["by_grader"] == {"output_contains": ["greeting"]}

    analytics = c.get(f"/analytics?suite_id={sid}").json()
    assert len(analytics) == 1 and analytics[0]["run_id"] == rid

    html_res = c.get(f"/runs/{rid}/report?format=html")
    assert html_res.status_code == 200 and f"AgentProof Run #{rid}" in html_res.text

    sse_res = c.get(f"/runs/{rid}/events")
    assert sse_res.status_code == 200
    assert "event: case_result" in sse_res.text and "event: done" in sse_res.text


def test_phase4_cost_and_latency_gates():
    from agentproof.db import Run
    from agentproof.service import compare

    base = Run(
        id=1,
        suite_id=1,
        agent_url="http://x",
        status="completed",
        metrics_json={
            "pass_rate": 1.0,
            "case_outcomes": {"c1": True},
            "p95_latency_ms": 100.0,
            "total_cost_usd": 1.0,
        },
    )
    curr = Run(
        id=2,
        suite_id=1,
        agent_url="http://x",
        status="completed",
        metrics_json={
            "pass_rate": 1.0,
            "case_outcomes": {"c1": True},
            "p95_latency_ms": 160.0,
            "total_cost_usd": 1.5,
        },
    )
    assert compare(base, curr)["gate_passed"] is True
    lat_fail = compare(base, curr, max_latency_increase_pct=20.0)
    assert lat_fail["gate_passed"] is False and lat_fail["gate_reasons"]
    cost_fail = compare(base, curr, max_cost_increase_pct=20.0)
    assert cost_fail["gate_passed"] is False and cost_fail["gate_reasons"]


def test_phase4_cancel_and_github_summary(setup, tmp_path):
    c, url, _ = setup
    sid = c.post("/suites", json={"yaml_text": SUITE}).json()["id"]
    rid = c.post("/runs", json={"suite_id": sid, "agent_url": url}).json()["id"]
    assert c.post(f"/runs/{rid}/cancel").status_code == 409

    # Test cancelling a queued run directly in DB via CLI
    from agentproof.db import Run, engine

    db = engine()
    with Session(db) as s:
        qrun = Run(suite_id=sid, agent_url=url, status="queued")
        s.add(qrun)
        s.commit()
        qrid = qrun.id
    db.dispose()

    cli = CliRunner()
    res = cli.invoke(app, ["cancel", str(qrid)])
    assert res.exit_code == 0 and "cancelled" in res.output

    report_path = tmp_path / "rep.json"
    report_path.write_text(json.dumps(c.get(f"/runs/{rid}/report").json()))
    gh = cli.invoke(app, ["github-summary", "--report", str(report_path)])
    assert gh.exit_code == 0 and f"AgentProof Run #{rid}" in gh.output


def test_phase5_auth_and_keys(setup, monkeypatch):
    c, _, _ = setup
    monkeypatch.setenv("AGENTPROOF_DISABLE_AUTH", "0")
    assert c.get("/health").status_code == 200
    assert c.get("/suites").status_code == 401

    cli = CliRunner()
    created = cli.invoke(app, ["create-key", "ci-key"])
    assert created.exit_code == 0 and "ap_" in created.output
    raw_key = created.output.strip().split(": ")[-1]

    headers = {"Authorization": f"Bearer {raw_key}"}
    assert c.get("/suites", headers=headers).status_code == 200
    keys = c.get("/keys", headers=headers).json()
    assert len(keys) == 1 and keys[0]["name"] == "ci-key"

    assert c.delete(f"/keys/{keys[0]['id']}", headers=headers).status_code == 200
    assert c.get("/suites", headers=headers).status_code == 401


def test_phase5_ssrf_and_redaction(setup, monkeypatch):
    c, _, server = setup
    sid = c.post("/suites", json={"yaml_text": SUITE}).json()["id"]

    # Link-local metadata is always blocked even when private URLs are allowed
    meta = "http://169.254.169.254/latest/meta-data"
    monkeypatch.setenv("AGENT_URLS", meta)
    assert c.post("/runs", json={"suite_id": sid, "agent_url": meta}).status_code == 422

    # Loopback blocked when ALLOW_PRIVATE_AGENT_URLS=0
    monkeypatch.setenv("ALLOW_PRIVATE_AGENT_URLS", "0")
    local = f"http://127.0.0.1:{server.server_port}/agent"
    monkeypatch.setenv("AGENT_URLS", local)
    assert c.post("/runs", json={"suite_id": sid, "agent_url": local}).status_code == 422

    # Secret redaction in stored traces
    monkeypatch.setenv("ALLOW_PRIVATE_AGENT_URLS", "1")
    server.words = iter(["hello sk-secretvalue1234567890", "hello"])
    rid = c.post("/runs", json={"suite_id": sid, "agent_url": local}).json()["id"]
    results = c.get(f"/runs/{rid}/results").json()
    assert "sk-secretvalue1234567890" not in results[0]["output"]
    assert "[REDACTED]" in results[0]["output"]


def test_phase5_rate_limiting(setup, monkeypatch):
    c, _, _ = setup
    api.write_limiter._hits.clear()
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "2")
    assert c.post("/suites", json={"yaml_text": SUITE}).status_code == 201
    assert c.post("/suites", json={"yaml_text": SUITE}).status_code == 201
    assert c.post("/suites", json={"yaml_text": SUITE}).status_code == 429

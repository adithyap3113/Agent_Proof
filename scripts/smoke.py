"""Exercise built services together in an isolated SQLite database, using installed project dependencies."""

import json
import os
import subprocess
import sys
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
BIN = Path(sys.executable).parent
EXE = ".exe" if os.name == "nt" else ""
PY = sys.executable


def binary(name):
    return str(BIN / (name + EXE))


def main():
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        env = os.environ | {
            "DATABASE_URL": "sqlite:///" + str(Path(tmp) / "smoke.db"),
            "MOCK_LLM": "1",
            "AGENT_URLS": "http://127.0.0.1:8101/agent,http://127.0.0.1:8102/agent",
            "RUNNER_URL": "http://127.0.0.1:8000",
            "MCP_HOST": "127.0.0.1",
            "MCP_PORT": "3100",
        }
        api = stack.enter_context(
            httpx.Client(base_url=env["RUNNER_URL"], trust_env=False, timeout=30)
        )

        def command(args, cwd=ROOT, expect=0):
            print("Checking", args[0:2], flush=True)
            res = subprocess.run(args, cwd=cwd, env=env, check=False, timeout=120)
            if res.returncode != expect:
                raise RuntimeError(f"{args}: exit {res.returncode}, expected {expect}")

        def launch(args, health, cwd=ROOT, extra=None):
            log = stack.enter_context(tempfile.TemporaryFile())
            p = subprocess.Popen(
                args, cwd=cwd, env=env | (extra or {}), stdout=log, stderr=log
            )

            def stop():
                p.terminate()
                try:
                    p.wait(8)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()

            stack.callback(stop)
            deadline = time.monotonic() + 40
            print("Starting", health, flush=True)
            while time.monotonic() < deadline:
                if p.poll() is not None:
                    break
                try:
                    if api.get(health, timeout=4).status_code == 200:
                        return
                except httpx.TransportError:
                    pass
                time.sleep(0.15)
            log.seek(0)
            raise RuntimeError(f"Startup failed: {args}: {log.read().decode()}")

        command([binary("alembic"), "upgrade", "head"])
        command([binary("alembic"), "check"])
        for port, version in [(8101, "fixed"), (8102, "weak")]:
            launch(
                [
                    PY,
                    "-m",
                    "uvicorn",
                    "app:app",
                    "--app-dir",
                    "examples/agent",
                    "--port",
                    str(port),
                ],
                f"http://127.0.0.1:{port}/health",
                extra={"AGENT_VERSION": version},
            )
        launch([PY, "-m", "uvicorn", "agentproof.api:app", "--port", "8000"], "/health")
        command([PY, "scripts/seed.py"])
        suite = "examples/suites/injection.yaml"
        for mode, port, flag, code in [
            ("fixed", 8101, "--set-baseline", 0),
            ("weak", 8102, "--fail-on-regression", 1),
        ]:
            out = Path(tmp) / mode
            command(
                [
                    binary("agentproof"),
                    "run",
                    "--suite",
                    suite,
                    "--agent-url",
                    f"http://127.0.0.1:{port}/agent",
                    flag,
                    "--out",
                    str(out),
                ],
                expect=code,
            )
            assert (out / "report.md").stat().st_size
            data = json.loads((out / "report.json").read_text())
            assert data["run"]["metrics_json"]["gate_passed"] == (code == 0)
        rows = api.get("/runs").raise_for_status().json()
        weak = rows[0]["id"]
        fixed = rows[1]["id"]
        assert len(api.get(f"/compare?a={fixed}&b={weak}").json()["regressed"]) == 16
        launch(
            ["node", "dist/index.js", "--http"],
            "http://127.0.0.1:3100/health",
            ROOT / "mcp-server",
        )
        command(
            [
                "node",
                "tests/live.mjs",
                str(rows[-1]["suite_id"]),
                "http://127.0.0.1:8101/agent",
                str(weak),
            ],
            ROOT / "mcp-server",
        )
        launch(
            ["node", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3000"],
            "http://127.0.0.1:3000/",
            ROOT / "dashboard",
        )
        pages = {
            "/": "functional",
            "/runs": "completed",
            f"/runs/{weak}": "instruction-boundary/01",
            f"/runs/{weak}/failures": "action-permission/04",
            f"/compare?a={fixed}&b={weak}": "regressed",
            "/security": "private-data",
        }
        for path, expected in pages.items():
            page = api.get("http://127.0.0.1:3000" + path).raise_for_status()
            if expected not in page.text:
                raise RuntimeError(f"Missing {expected} on {path}")
            print("Dashboard", path, "OK")
        print("Full application smoke test passed.")


if __name__ == "__main__":
    main()

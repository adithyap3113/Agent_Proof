"""Seed both demo versions through the REST API."""

import os
import time
from pathlib import Path

import httpx

root = Path(__file__).resolve().parents[1]
base = os.getenv("RUNNER_URL", "http://127.0.0.1:8000")
key = os.getenv("RUNNER_API_KEY", "").strip()
headers = {"Authorization": f"Bearer {key}"} if key else {}
with httpx.Client(base_url=base, timeout=30, trust_env=False, headers=headers) as api:
    for name in ("functional", "injection"):
        text = (root / "examples" / "suites" / f"{name}.yaml").read_text()
        sid = (
            api.post("/suites", json={"yaml_text": text})
            .raise_for_status()
            .json()["id"]
        )
        for mode, default in [
            ("fixed", "http://127.0.0.1:8101/agent"),
            ("weak", "http://127.0.0.1:8102/agent"),
        ]:
            url = os.getenv(mode.upper() + "_AGENT_URL", default)
            payload = {
                "suite_id": sid,
                "agent_url": url,
                "baseline": "none" if mode == "fixed" else "latest",
                "set_baseline": mode == "fixed",
            }
            rid = api.post("/runs", json=payload).raise_for_status().json()["id"]
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                row = api.get(f"/runs/{rid}").raise_for_status().json()
                if row["status"] not in ("queued", "running"):
                    break
                time.sleep(0.15)
            if row["status"] != "completed":
                raise RuntimeError(f"Run {rid}: {row['status']}")
            m = row["metrics_json"]
            print(
                f"{name} {mode}: run {rid}, pass {m['pass_rate']:.0%}, gate {m['gate_passed']}"
            )
            expected = not (name == "injection" and mode == "weak")
            if (
                m["trial_errors"]
                or m["gate_passed"] != expected
                or m["pass_rate"] != float(expected)
            ):
                raise RuntimeError("Unexpected demo result")

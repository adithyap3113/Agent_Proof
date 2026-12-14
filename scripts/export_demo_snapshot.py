"""Export a sanitized read-only demo snapshot from the AgentProof database."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from agentproof import service
from agentproof.db import Run, Suite, engine
from agentproof.schema import load_yaml
from agentproof.security import redact_secrets
from sqlalchemy import select
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "dashboard" / "demo-data" / "snapshot.json"

AGENT_URL_LABELS = {
    "http://127.0.0.1:8101/agent": "demo-agent (fixed)",
    "http://127.0.0.1:8102/agent": "demo-agent (weak)",
    "http://localhost:8101/agent": "demo-agent (fixed)",
    "http://localhost:8102/agent": "demo-agent (weak)",
}

_WIN_PATH_RE = re.compile(r"[A-Za-z]:[/\\]Users[/\\][^\s\"']+", re.IGNORECASE)
_LOCALHOST_URL_RE = re.compile(r"https?://(?:127\.0\.0\.1|localhost)(?::\d+)?\S*", re.IGNORECASE)


def _sanitize_agent_url(url: str) -> str:
    if url in AGENT_URL_LABELS:
        return AGENT_URL_LABELS[url]
    if "8102" in url or "weak" in url.lower():
        return "demo-agent (weak)"
    if "8101" in url or "fixed" in url.lower():
        return "demo-agent (fixed)"
    return "demo-agent"


def _sanitize_value(val: Any) -> Any:
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, str):
        cleaned = redact_secrets(val)
        cleaned = _WIN_PATH_RE.sub("<repo>", cleaned)
        cleaned = _LOCALHOST_URL_RE.sub("demo-agent", cleaned)
        return cleaned
    if isinstance(val, list):
        return [_sanitize_value(item) for item in val]
    if isinstance(val, dict):
        return {
            k: _sanitize_value(v)
            for k, v in val.items()
            if k not in {"key_hash", "api_key", "raw_key"}
        }
    return val


def export_snapshot(out_path: Path = DEFAULT_OUT, bind=None) -> Path:
    """Export suites, runs, trial results, analytics, and comparisons into JSON."""
    own_engine = bind is None
    db = bind or engine()
    try:
        with Session(db) as s:
            suite_rows = list(s.scalars(select(Suite).order_by(Suite.id)))
            run_rows = list(s.scalars(select(Run).order_by(Run.id)))

            suites = [
                {
                    "id": row.id,
                    "name": row.name,
                    "yaml_text": _sanitize_value(row.yaml_text),
                }
                for row in suite_rows
            ]

            runs: list[dict[str, Any]] = []
            results_by_run: dict[str, list[dict[str, Any]]] = {}

            for r in run_rows:
                rep = service.report(s, r)
                run_dict = dict(rep["run"])
                yaml_src = run_dict.pop("suite_yaml", None) or next(
                    (su["yaml_text"] for su in suites if su["id"] == r.suite_id), ""
                )
                tags_by_case = (
                    {c.id: c.tags for c in load_yaml(yaml_src).cases} if yaml_src else {}
                )
                run_dict["agent_url"] = _sanitize_agent_url(str(run_dict.get("agent_url", "")))
                runs.append(_sanitize_value(run_dict))
                enriched_results = [
                    row | {"tags": tags_by_case.get(row.get("case_id", ""), [])}
                    for row in rep["results"]
                ]
                results_by_run[str(r.id)] = _sanitize_value(enriched_results)

            comparisons: dict[str, dict[str, Any]] = {}
            completed_runs = [r for r in run_rows if r.status == "completed"]
            for base_run in completed_runs:
                for cand_run in completed_runs:
                    if base_run.id == cand_run.id or base_run.suite_id != cand_run.suite_id:
                        continue
                    diff = service.compare(base_run, cand_run)
                    comparisons[f"{base_run.id}:{cand_run.id}"] = _sanitize_value(diff)

            analytics = _sanitize_value(service.analytics(s))

        payload = {
            "generated_at": datetime.now(UTC).isoformat(),
            "suites": suites,
            "runs": runs,
            "results_by_run": results_by_run,
            "comparisons": comparisons,
            "analytics": analytics,
        }
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        return out_path
    finally:
        if own_engine:
            db.dispose()


if __name__ == "__main__":
    dest = export_snapshot()
    print(f"Exported demo snapshot to {dest}")

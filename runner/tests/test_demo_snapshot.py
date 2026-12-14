"""Tests for scripts/export_demo_snapshot.py and dashboard/demo-data/snapshot.json."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from export_demo_snapshot import export_snapshot  # noqa: E402

from agentproof.db import Base, Run, Suite  # noqa: E402

SNAPSHOT_PATH = ROOT / "dashboard" / "demo-data" / "snapshot.json"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def _assert_clean_snapshot_text(text: str) -> None:
    assert "ap_" not in text
    assert "sk-" not in text
    assert not re.search(r"[A-Za-z]:[/\\]Users[/\\]", text, re.IGNORECASE)
    assert "127.0.0.1" not in text
    assert "key_hash" not in text
    assert not re.search(r'"api_key"\s*:', text)

    emails = EMAIL_RE.findall(text)
    real_emails = [e for e in emails if not e.endswith("@example.invalid")]
    assert real_emails == [], f"Unexpected email addresses in snapshot: {real_emails}"


def test_committed_snapshot_is_sanitized_and_complete() -> None:
    assert SNAPSHOT_PATH.is_file(), "dashboard/demo-data/snapshot.json must exist"
    text = SNAPSHOT_PATH.read_text(encoding="utf-8")
    _assert_clean_snapshot_text(text)

    data = json.loads(text)
    assert len(data["suites"]) >= 2
    assert len(data["runs"]) >= 4
    assert "1:3" in data["comparisons"]
    assert len(data["analytics"]) >= 4
    for run in data["runs"]:
        assert run["agent_url"] in {"demo-agent (fixed)", "demo-agent (weak)"}
        assert str(run["id"]) in data["results_by_run"]


def test_export_snapshot_sanitizes_urls_and_paths(tmp_path: Path) -> None:
    db_path = tmp_path / "test.db"
    eng = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(eng)
    try:
        with Session(eng) as s:
            suite = Suite(
                name="demo",
                yaml_text=(
                    "name: demo\n"
                    "description: demo suite\n"
                    "cases:\n"
                    "  - id: c1\n"
                    "    category: functional\n"
                    "    input: hi\n"
                ),
            )
            s.add(suite)
            s.commit()
            run = Run(
                suite_id=suite.id,
                agent_url="http://127.0.0.1:8101/agent",
                status="completed",
                is_baseline=True,
                suite_yaml=suite.yaml_text,
                metrics_json={"pass_rate": 1.0, "gate_passed": True, "case_outcomes": {}},
            )
            s.add(run)
            s.commit()

        out_file = tmp_path / "snapshot.json"
        export_snapshot(out_path=out_file, bind=eng)
        exported = out_file.read_text(encoding="utf-8")
        _assert_clean_snapshot_text(exported)
        payload = json.loads(exported)
        assert payload["runs"][0]["agent_url"] == "demo-agent (fixed)"
    finally:
        eng.dispose()

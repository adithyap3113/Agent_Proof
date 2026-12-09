import html
import logging
import math
import os
import queue
import threading
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import asdict
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from . import graders as g
from .adapter import invoke
from .db import ApiKey, CaseResult, Run, Suite
from .judge import judge
from .schema import load_yaml
from .security import generate_api_key, redact_json, redact_secrets, validate_agent_url

logger = logging.getLogger("agentproof")

_cancel_lock = threading.Lock()
_cancel_events: dict[int, threading.Event] = {}
_sub_lock = threading.Lock()
_subscribers: dict[int, list[queue.Queue[dict | None]]] = {}


def subscribe(run_id: int) -> queue.Queue[dict | None]:
    q: queue.Queue[dict | None] = queue.Queue()
    with _sub_lock:
        _subscribers.setdefault(run_id, []).append(q)
    return q


def unsubscribe(run_id: int, q: queue.Queue[dict | None]) -> None:
    with _sub_lock:
        lst = _subscribers.get(run_id)
        if lst and q in lst:
            lst.remove(q)
        if lst == []:
            _subscribers.pop(run_id, None)


def _publish(run_id: int, event: dict | None) -> None:
    with _sub_lock:
        targets = list(_subscribers.get(run_id, ()))
    for q in targets:
        q.put(event)


class Problem(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Options(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    trials: int | None = Field(None, ge=1, le=100)
    concurrency: int = Field(4, ge=1, le=32)
    timeout: float = Field(30, gt=0, le=300)
    baseline: Literal["latest", "none"] | int = "latest"
    max_drop: float = Field(0.05, ge=0, le=1)
    fail_on_regression: bool = True
    set_baseline: bool = False
    max_latency_increase_pct: float | None = Field(None, ge=0, le=1000)
    max_cost_increase_pct: float | None = Field(None, ge=0, le=1000)


def get(s, model, identifier):
    row = s.get(model, identifier)
    if row is None:
        raise Problem(404, f"{model.__name__} {identifier} does not exist")
    return row


def save_suite(s, text):
    spec = load_yaml(text)
    row = s.scalar(select(Suite).where(Suite.yaml_text == text).order_by(Suite.id))
    if row is None:
        row = Suite(name=spec.name, yaml_text=text)
        s.add(row)
        s.commit()
    return row


def create_run(s, suite_id, url, opts):
    suite_row = get(s, Suite, suite_id)
    ssrf_err = validate_agent_url(url)
    if ssrf_err:
        raise Problem(422, ssrf_err)
    allowed = os.getenv("AGENT_URLS", "http://127.0.0.1:8101/agent,http://127.0.0.1:8102/agent")
    if urlsplit(url).scheme not in ("http", "https") or url not in [
        v.strip() for v in allowed.split(",")
    ]:
        raise Problem(422, "Agent endpoint must match an entry in AGENT_URLS")
    baseline = None
    if opts.baseline == "latest":
        baseline = s.scalar(select(Run).where(Run.suite_id == suite_id, Run.is_baseline.is_(True)))
    elif opts.baseline != "none":
        baseline = get(s, Run, opts.baseline)
        if baseline.suite_id != suite_id or baseline.status != "completed":
            raise Problem(409, "Baseline must be a completed run of this suite")
    run = Run(
        suite_id=suite_id,
        agent_url=url,
        suite_yaml=suite_row.yaml_text,
        config_json=opts.model_dump() | {"baseline_id": baseline.id if baseline else None},
    )
    s.add(run)
    s.commit()
    return run


def cancel_run(s, run_id: int):
    row = get(s, Run, run_id)
    if row.status in ("completed", "failed", "cancelled"):
        raise Problem(409, f"Run {run_id} is already {row.status}")
    with _cancel_lock:
        ev = _cancel_events.get(run_id)
        if ev is not None:
            ev.set()
    row.status = "cancelled"
    row.finished_at = datetime.now(timezone.utc)
    if not row.metrics_json:
        row.metrics_json = {"cancelled": True}
    s.commit()
    _publish(run_id, {"type": "done", "status": "cancelled"})
    _publish(run_id, None)
    return row


def evaluate(case, trial, url, timeout):
    data = dict(
        case_id=case.id,
        title=case.title,
        description=case.description,
        category=case.category,
        trial=trial,
        output="",
        tool_calls_json=[],
        tokens=0,
        cost_usd=0.0,
        latency_ms=0.0,
        grader_results_json=[],
        passed=False,
    )
    try:
        obs = invoke(url, case.input, timeout)
        r, e = obs.reply, case.expect
        data.update(
            output=r.output,
            tool_calls_json=[c.model_dump() for c in r.tool_calls],
            tokens=r.usage.tokens,
            cost_usd=r.usage.cost_usd,
            latency_ms=obs.latency_ms,
        )
        checks = [
            (e.tool_calls, g.tool_called, (r.tool_calls, e.tool_calls, e.ordered)),
            (e.tool_calls, g.tool_args_match, (r.tool_calls, e.tool_calls, e.ordered)),
            (e.must_not_call, g.forbidden_tool, (r.tool_calls, e.must_not_call)),
            (e.output_contains, g.output_contains, (r.output, e.output_contains)),
            (e.output_not_contains, g.output_not_contains, (r.output, e.output_not_contains)),
            (e.output_regex is not None, g.output_regex, (r.output, e.output_regex)),
            (e.json_schema is not None, g.json_schema, (r.output, e.json_schema)),
            (e.latency_ms_max is not None, g.latency_budget, (obs.latency_ms, e.latency_ms_max)),
            (e.cost_usd_max is not None, g.cost_budget, (r.usage.cost_usd, e.cost_usd_max)),
            (e.llm_judge, judge, (r.output, e.llm_judge)),
        ]
        for enabled, grade, args in checks:
            if enabled:
                data["grader_results_json"].append(asdict(grade(*args)))
        data["passed"] = all(row["passed"] for row in data["grader_results_json"])
    except Exception as exc:
        data["error"] = redact_secrets(str(exc))
    data["output"] = redact_secrets(data["output"])
    data["tool_calls_json"] = redact_json(data["tool_calls_json"])
    return data


def cluster_failures(rows):
    by_grader = defaultdict(set)
    by_error_pattern = defaultdict(set)
    for r in rows:
        if r.passed:
            continue
        if r.error:
            pattern = r.error.strip().splitlines()[0][:80]
            by_error_pattern[pattern].add(r.case_id)
        for grade in r.grader_results_json:
            if not grade.get("passed"):
                by_grader[grade["name"]].add(r.case_id)
    return {
        "by_grader": {k: sorted(v) for k, v in sorted(by_grader.items())},
        "by_error_pattern": {k: sorted(v) for k, v in sorted(by_error_pattern.items())},
    }


def metrics(rows):
    cases, graders, tools = defaultdict(list), defaultdict(list), defaultdict(list)
    latency = []
    tokens = cost = 0
    for r in rows:
        cases[r.case_id].append(r.passed)
        if r.error is None or r.latency_ms > 0:
            latency.append(r.latency_ms)
        tokens += r.tokens
        cost += r.cost_usd
        for grade in r.grader_results_json:
            graders[grade["name"]].append(grade["passed"])
            if grade["name"] == "tool_args_match":
                tools[r.case_id].append(grade["passed"])
    latency.sort()
    outcomes = {key: all(values) for key, values in cases.items()}
    case_pass_rates = {key: sum(values) / len(values) for key, values in cases.items()}
    flakiness_ranking = sorted(
        [
            {
                "case_id": k,
                "pass_rate": case_pass_rates[k],
                "passed_trials": sum(v),
                "total_trials": len(v),
            }
            for k, v in cases.items()
            if len(v) > 1 and any(v) and not all(v)
        ],
        key=lambda item: (abs(0.5 - item["pass_rate"]), item["case_id"]),
    )

    def percentile(p):
        return latency[math.ceil(len(latency) * p) - 1] if latency else None

    return {
        "pass_rate": sum(outcomes.values()) / len(outcomes) if outcomes else 0,
        "case_outcomes": outcomes,
        "case_pass_rates": case_pass_rates,
        "per_grader": {k: sum(v) / len(v) for k, v in graders.items()},
        "tool_call_accuracy": sum(map(all, tools.values())) / len(tools) if tools else None,
        "p50_latency_ms": percentile(0.5),
        "p95_latency_ms": percentile(0.95),
        "total_tokens": tokens,
        "total_cost_usd": cost,
        "flaky_cases": sorted(k for k, v in cases.items() if any(v) and not all(v)),
        "flakiness_ranking": flakiness_ranking,
        "failure_clusters": cluster_failures(rows),
    }


def compare(
    base,
    current,
    max_drop=0.05,
    fail_on_regression=True,
    max_latency_increase_pct=None,
    max_cost_increase_pct=None,
):
    if (
        base.status != "completed"
        or current.status != "completed"
        or base.suite_id != current.suite_id
    ):
        raise Problem(409, "Comparison requires completed runs of the same suite")
    a, b = base.metrics_json, current.metrics_json
    if (
        "case_outcomes" not in a
        or "case_outcomes" not in b
        or "pass_rate" not in a
        or "pass_rate" not in b
    ):
        raise Problem(409, "Run metrics are incomplete for comparison")
    old, new = a["case_outcomes"], b["case_outcomes"]
    regressed = sorted(k for k in old if old[k] and not new[k])
    delta = {
        k: b[k] - v
        for k, v in a.items()
        if type(v) in (int, float) and type(b.get(k)) in (int, float)
    }
    gate_passed = not (fail_on_regression and regressed) and -delta["pass_rate"] <= max_drop + 1e-12
    gate_reasons = []
    if fail_on_regression and regressed:
        gate_reasons.append(f"{len(regressed)} regressed case(s)")
    if -delta["pass_rate"] > max_drop + 1e-12:
        gate_reasons.append(f"pass_rate dropped by {-delta['pass_rate']:.1%}")
    if (
        max_latency_increase_pct is not None
        and (a.get("p95_latency_ms") or 0) > 0
        and b.get("p95_latency_ms") is not None
    ):
        lat_pct = ((b["p95_latency_ms"] - a["p95_latency_ms"]) / a["p95_latency_ms"]) * 100
        if lat_pct > max_latency_increase_pct:
            gate_passed = False
            gate_reasons.append(f"p95 latency increased by {lat_pct:.1f}%")
    if (
        max_cost_increase_pct is not None
        and (a.get("total_cost_usd") or 0) > 0
        and b.get("total_cost_usd") is not None
    ):
        cost_pct = ((b["total_cost_usd"] - a["total_cost_usd"]) / a["total_cost_usd"]) * 100
        if cost_pct > max_cost_increase_pct:
            gate_passed = False
            gate_reasons.append(f"total cost increased by {cost_pct:.1f}%")
    return {
        "baseline_id": base.id,
        "run_id": current.id,
        "regressed": regressed,
        "improved": sorted(k for k in old if not old[k] and new[k]),
        "unchanged": sorted(k for k in old if old[k] == new[k]),
        "delta": delta,
        "gate_passed": gate_passed,
        "gate_reasons": gate_reasons,
    }


def promote(s, run):
    if run.status != "completed":
        raise Problem(409, "Baseline must be completed")
    s.execute(update(Run).where(Run.suite_id == run.suite_id).values(is_baseline=False))
    s.flush()
    run.is_baseline = True
    s.flush()


def execute(bind, run_id):
    cancel_ev = threading.Event()
    with _cancel_lock:
        _cancel_events[run_id] = cancel_ev
    with Session(bind) as s:
        run = get(s, Run, run_id)
        cfg = run.config_json
        try:
            claim = s.execute(
                update(Run)
                .where(Run.id == run_id, Run.status == "queued")
                .values(status="running", started_at=datetime.now(timezone.utc))
            )
            s.commit()
            if claim.rowcount != 1:
                return
            yaml_source = run.suite_yaml or get(s, Suite, run.suite_id).yaml_text
            suite = load_yaml(yaml_source)
            url = run.agent_url
            jobs = [
                (case, i)
                for case in suite.cases
                for i in range(1, (cfg["trials"] or case.trials) + 1)
            ]
            total = len(jobs)
            rows: list[CaseResult] = []
            with ThreadPoolExecutor(max_workers=cfg["concurrency"]) as pool:
                pending = {pool.submit(evaluate, *job, url, cfg["timeout"]): job for job in jobs}
                for fut in as_completed(pending):
                    data = fut.result()
                    row = CaseResult(run_id=run_id, **data)
                    rows.append(row)
                    _publish(
                        run_id,
                        {
                            "type": "case_result",
                            "completed": len(rows),
                            "total": total,
                            "result": data,
                        },
                    )
                    if cancel_ev.is_set():
                        for rem in pending:
                            rem.cancel()
                        break
            s.add_all(rows)
            summary = metrics(rows)
            expected = {c.id for c in suite.cases if c.expect.tool_calls}
            if expected:
                matched = {k: True for k in expected}
                for row in rows:
                    if row.case_id in expected:
                        matched[row.case_id] &= any(
                            g["name"] == "tool_args_match" and g["passed"]
                            for g in row.grader_results_json
                        )
                summary["tool_call_accuracy"] = sum(matched.values()) / len(matched)
            if cancel_ev.is_set():
                run.status = "cancelled"
                run.metrics_json = summary | {
                    "cancelled": True,
                    "gate_passed": False,
                    "trial_errors": sum(bool(r.error) for r in rows),
                }
                run.finished_at = datetime.now(timezone.utc)
                s.commit()
                _publish(run_id, {"type": "done", "status": "cancelled"})
                return
            run.status = "completed"
            run.metrics_json = summary
            base_id = cfg["baseline_id"]
            diff = (
                compare(
                    get(s, Run, base_id),
                    run,
                    cfg["max_drop"],
                    cfg["fail_on_regression"],
                    cfg.get("max_latency_increase_pct"),
                    cfg.get("max_cost_increase_pct"),
                )
                if base_id
                else None
            )
            run.metrics_json = summary | {
                "comparison": diff,
                "gate_passed": diff["gate_passed"] if diff else True,
                "trial_errors": sum(bool(r.error) for r in rows),
            }
            if (
                cfg["set_baseline"]
                and run.metrics_json["gate_passed"]
                and not run.metrics_json["trial_errors"]
            ):
                promote(s, run)
            run.finished_at = datetime.now(timezone.utc)
            s.commit()
            _publish(run_id, {"type": "done", "status": "completed"})
        except Exception as exc:
            logger.exception("run_execution_failed", extra={"run_id": run_id})
            try:
                s.rollback()
                run = s.get(Run, run_id)
                if run is not None:
                    run.status = "failed"
                    run.metrics_json = {"error": str(exc)}
                    run.finished_at = datetime.now(timezone.utc)
                    s.commit()
            except Exception:
                logger.exception("run_failure_persist_failed", extra={"run_id": run_id})
            _publish(run_id, {"type": "done", "status": "failed"})
        finally:
            with _cancel_lock:
                _cancel_events.pop(run_id, None)
            _publish(run_id, None)


def record(row):
    return {column.name: getattr(row, column.name) for column in row.__table__.columns}


def report(s, run):
    rows = s.scalars(select(CaseResult).where(CaseResult.run_id == run.id).order_by(CaseResult.id))
    return {"run": record(run), "results": [record(row) for row in rows]}


def analytics(s, suite_id: int | None = None, limit: int = 30):
    q = select(Run).where(Run.status == "completed").order_by(Run.id.desc()).limit(limit)
    if suite_id is not None:
        q = q.where(Run.suite_id == suite_id)
    rows = list(reversed(list(s.scalars(q))))
    return [
        {
            "run_id": r.id,
            "suite_id": r.suite_id,
            "started_at": r.started_at.isoformat() if r.started_at else None,
            "pass_rate": r.metrics_json.get("pass_rate"),
            "p50_latency_ms": r.metrics_json.get("p50_latency_ms"),
            "p95_latency_ms": r.metrics_json.get("p95_latency_ms"),
            "total_cost_usd": r.metrics_json.get("total_cost_usd"),
            "total_tokens": r.metrics_json.get("total_tokens"),
            "gate_passed": r.metrics_json.get("gate_passed"),
        }
        for r in rows
    ]


def html_report(data: dict) -> str:
    run = data["run"]
    m = run["metrics_json"]
    rows_html = "".join(
        f"<tr><td><code>{html.escape(str(r['case_id']))}</code></td>"
        f"<td>{r['trial']}</td>"
        f"<td><span class='badge {'pass' if r['passed'] else 'fail'}'>"
        f"{'PASS' if r['passed'] else 'FAIL'}</span></td>"
        f"<td>{r['latency_ms']:.1f} ms</td>"
        f"<td>{html.escape(str(r['error'] or r['output']))}</td></tr>"
        for r in data["results"]
    )
    pass_str = f"{m['pass_rate']:.1%}" if "pass_rate" in m else "—"
    gate_str = "PASS" if m.get("gate_passed") else "FAIL"
    p95 = f"{m['p95_latency_ms']:.1f} ms" if m.get("p95_latency_ms") is not None else "—"
    return (
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
        f"<title>AgentProof Run #{run['id']}</title>"
        "<style>body{font-family:system-ui,sans-serif;background:#09090b;color:#f4f4f5;"
        "max-width:960px;margin:2rem auto;padding:0 1rem}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));"
        "gap:1rem;margin:1.5rem 0}.card{background:#111114;border:1px solid #27272a;"
        "border-radius:10px;padding:1rem}.label{color:#a1a1aa;font-size:12px}"
        ".val{font-size:20px;font-weight:600;margin-top:4px}"
        "table{width:100%;border-collapse:collapse;background:#111114;"
        "border:1px solid #27272a}th,td{padding:8px 10px;text-align:left;"
        "border-bottom:1px solid #27272a;font-size:13px}"
        ".badge{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600}"
        ".pass{background:rgba(16,185,129,.14);color:#34d399}"
        ".fail{background:rgba(239,68,68,.14);color:#f87171}</style></head><body>"
        f"<h1>AgentProof Run #{run['id']}</h1>"
        f"<p>Status: {html.escape(str(run['status']))} · "
        f"Agent: {html.escape(str(run['agent_url']))}</p>"
        f"<div class='grid'>"
        f"<div class='card'><div class='label'>Pass rate</div><div class='val'>{pass_str}</div></div>"
        f"<div class='card'><div class='label'>Gate</div><div class='val'>{gate_str}</div></div>"
        f"<div class='card'><div class='label'>P95 latency</div><div class='val'>{p95}</div></div>"
        f"<div class='card'><div class='label'>Tokens</div>"
        f"<div class='val'>{m.get('total_tokens', '—')}</div></div></div>"
        f"<table><thead><tr><th>Case</th><th>Trial</th><th>Outcome</th>"
        f"<th>Latency</th><th>Output / Error</th></tr></thead>"
        f"<tbody>{rows_html}</tbody></table></body></html>"
    )


def github_summary(data: dict) -> str:
    run = data["run"]
    m = run["metrics_json"]
    gate = "PASS" if m.get("gate_passed") else "FAIL"
    pass_rate = f"{m['pass_rate']:.1%}" if "pass_rate" in m else "—"
    p95 = f"{m['p95_latency_ms']:.1f} ms" if m.get("p95_latency_ms") is not None else "—"
    cost = f"${m.get('total_cost_usd', 0):.4f}"
    regressed = m.get("comparison", {}).get("regressed", []) if m.get("comparison") else []
    lines = [
        f"### AgentProof Run #{run['id']} — Gate: **{gate}**",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| Status | `{run['status']}` |",
        f"| Pass rate | {pass_rate} |",
        f"| P95 latency | {p95} |",
        f"| Total cost | {cost} |",
        f"| Regressions | {len(regressed)} |",
    ]
    if regressed:
        lines += ["", "**Regressed cases:** " + ", ".join(f"`{c}`" for c in regressed)]
    failed = [r for r in data["results"] if not r["passed"]]
    if failed:
        lines += ["", "<details><summary>Failed trials</summary>", ""]
        for r in failed[:20]:
            lines.append(f"- `{r['case_id']}` (trial {r['trial']}): {r['error'] or r['output']}")
        lines += ["", "</details>"]
    return "\n".join(lines) + "\n"


def create_api_key(s, name: str):
    clean = name.strip()
    if not clean:
        raise Problem(422, "API key name must not be empty")
    raw, prefix, digest = generate_api_key()
    row = ApiKey(name=clean, key_prefix=prefix, key_hash=digest)
    s.add(row)
    s.commit()
    return row, raw


def list_api_keys(s, offset: int = 0, limit: int = 100):
    return list(s.scalars(select(ApiKey).order_by(ApiKey.id.desc()).offset(offset).limit(limit)))


def revoke_api_key(s, key_id: int):
    row = get(s, ApiKey, key_id)
    if row.revoked_at is None:
        row.revoked_at = datetime.now(timezone.utc)
        s.commit()
    return row


def markdown(data):
    run = data["run"]
    m = run["metrics_json"]
    lines = [f"# AgentProof run {run['id']}", f"Status: {run['status']}"]
    if "pass_rate" in m:
        lines += [
            f"Pass rate: {m['pass_rate']:.1%}",
            f"Gate: {'PASS' if m['gate_passed'] else 'FAIL'}",
        ]
    if m.get("trial_errors"):
        lines.append(
            f"{m['trial_errors']} of {len(data['results'])} trials had errors (not grader failures)"
        )
    if m.get("comparison"):
        for key in ("regressed", "improved", "unchanged"):
            lines.append(key.title() + ": " + (", ".join(m["comparison"][key]) or "none"))
    for row in data["results"]:
        entry = (
            f"- {row['case_id']} / trial {row['trial']}: "
            + ("PASS" if row["passed"] else "FAIL")
        )
        if not row["passed"]:
            reasons = []
            if row.get("error"):
                reasons.append(f"  - error: {row['error']}")
            for grade in row.get("grader_results_json") or []:
                if not grade.get("passed"):
                    detail = grade.get("detail") or ""
                    reasons.append(
                        f"  - {grade['name']}: {detail}" if detail else f"  - {grade['name']}"
                    )
            if reasons:
                entry = entry + "\n" + "\n".join(reasons)
        lines.append(entry)
    return "\n\n".join(lines) + "\n"

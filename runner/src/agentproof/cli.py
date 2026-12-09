import json
from pathlib import Path

import typer
from sqlalchemy.orm import Session

from . import service
from .db import Run, engine

app = typer.Typer()


@app.callback()
def main():
    """Run and compare agent evaluations."""


@app.command()
def run(
    suite: Path = typer.Option(..., exists=True),
    agent_url: str = typer.Option(...),
    baseline: str = "latest",
    trials: int | None = None,
    concurrency: int = typer.Option(4, help="Number of concurrent trial requests."),
    timeout: float = typer.Option(30, help="Agent HTTP request timeout in seconds."),
    fail_on_regression: bool = True,
    max_drop: float = 0.05,
    max_latency_increase_pct: float | None = None,
    max_cost_increase_pct: float | None = None,
    set_baseline: bool = False,
    out: Path = Path("reports"),
):
    db = engine()
    try:
        opts = service.Options(
            trials=trials,
            baseline=baseline,
            concurrency=concurrency,
            timeout=timeout,
            max_drop=max_drop,
            fail_on_regression=fail_on_regression,
            max_latency_increase_pct=max_latency_increase_pct,
            max_cost_increase_pct=max_cost_increase_pct,
            set_baseline=set_baseline,
        )
        with Session(db) as s:
            spec = service.save_suite(s, suite.read_text(encoding="utf-8"))
            rid = service.create_run(s, spec.id, agent_url, opts).id
        service.execute(db, rid)
        with Session(db) as s:
            data = service.report(s, service.get(s, Run, rid))
        out.mkdir(parents=True, exist_ok=True)
        summary = service.markdown(data)
        (out / "report.md").write_text(summary, encoding="utf-8")
        (out / "report.json").write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")
        typer.echo(summary)
        typer.echo("Exit codes: 0 = pass, 1 = gate failed, 2 = errors")
        m = data["run"]["metrics_json"]
        if data["run"]["status"] != "completed" or m.get("trial_errors"):
            raise typer.Exit(2)
        if not m["gate_passed"]:
            raise typer.Exit(1)
    except (ValueError, OSError) as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(2) from exc
    finally:
        db.dispose()


@app.command()
def cancel(run_id: int = typer.Argument(..., help="Run ID to cancel")):
    """Cancel a queued or running evaluation."""
    db = engine()
    try:
        with Session(db) as s:
            row = service.cancel_run(s, run_id)
            rid, status = row.id, row.status
        typer.echo(f"Run {rid} status: {status}")
    except service.Problem as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(2) from exc
    finally:
        db.dispose()


@app.command("github-summary")
def github_summary(
    run_id: int | None = typer.Option(None, help="Run ID in database"),
    report: Path | None = typer.Option(None, exists=True, help="Path to report.json"),
):
    """Print a Markdown summary suitable for a GitHub PR comment."""
    if report is not None:
        data = json.loads(report.read_text(encoding="utf-8"))
        typer.echo(service.github_summary(data))
        return
    if run_id is None:
        typer.echo("Provide either --run-id or --report", err=True)
        raise typer.Exit(2)
    db = engine()
    try:
        with Session(db) as s:
            data = service.report(s, service.get(s, Run, run_id))
        typer.echo(service.github_summary(data))
    except service.Problem as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(2) from exc
    finally:
        db.dispose()


@app.command("create-key")
def create_key(name: str = typer.Argument(..., help="Label for the API key")):
    """Create a new runner API key and print it once."""
    db = engine()
    try:
        with Session(db) as s:
            row, raw = service.create_api_key(s, name)
            kid, prefix = row.id, row.key_prefix
        typer.echo(f"Created key {kid} ({prefix}...): {raw}")
    except service.Problem as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(2) from exc
    finally:
        db.dispose()


@app.command("list-keys")
def list_keys():
    """List runner API keys."""
    db = engine()
    try:
        with Session(db) as s:
            for row in service.list_api_keys(s):
                state = "revoked" if row.revoked_at else "active"
                typer.echo(f"{row.id}\t{row.name}\t{row.key_prefix}...\t{state}")
    finally:
        db.dispose()


@app.command("revoke-key")
def revoke_key(key_id: int = typer.Argument(..., help="API key ID to revoke")):
    """Revoke an existing runner API key."""
    db = engine()
    try:
        with Session(db) as s:
            row = service.revoke_api_key(s, key_id)
            kid = row.id
        typer.echo(f"Revoked key {kid}")
    except service.Problem as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(2) from exc
    finally:
        db.dispose()

import asyncio
import json
import logging
import os
import queue
import time
import uuid
from collections.abc import Iterator
from datetime import datetime, timezone

from fastapi import BackgroundTasks, Depends, FastAPI, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import service as svc
from .db import ApiKey, CaseResult, Run, Suite, engine
from .schema import MAX_YAML_BYTES, load_yaml
from .security import RateLimiter, hash_api_key, redact_secrets


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_secrets(record.getMessage()),
        }
        for key in ("request_id", "method", "path", "status_code", "duration_ms", "run_id"):
            val = getattr(record, key, None)
            if val is not None:
                payload[key] = val
        if record.exc_info:
            payload["exception"] = redact_secrets(self.formatException(record.exc_info))
        return json.dumps(payload, default=str)


def _configure_logging() -> logging.Logger:
    log = logging.getLogger("agentproof")
    if not log.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonFormatter())
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        log.propagate = False
    return log


logger = _configure_logging()

app = FastAPI(title="AgentProof", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex
    request.state.request_id = request_id
    start_ts = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = round((time.perf_counter() - start_ts) * 1000, 2)
        logger.exception(
            "unhandled_request_error",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": 500,
                "duration_ms": duration_ms,
            },
        )
        raise
    duration_ms = round((time.perf_counter() - start_ts) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "http_request",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "duration_ms": duration_ms,
        },
    )
    return response


database = engine()
write_limiter = RateLimiter()


def session() -> Iterator[Session]:
    with Session(database) as s:
        yield s


def require_auth(request: Request, s: Session = Depends(session)) -> None:
    if os.getenv("AGENTPROOF_DISABLE_AUTH", "0") == "1":
        return
    auth_header = request.headers.get("authorization", "")
    token = ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif request.headers.get("x-api-key"):
        token = request.headers.get("x-api-key", "").strip()
    if not token:
        raise svc.Problem(401, "Missing API key")
    digest = hash_api_key(token)
    row = s.scalar(select(ApiKey).where(ApiKey.key_hash == digest, ApiKey.revoked_at.is_(None)))
    if row is None:
        raise svc.Problem(401, "Invalid or revoked API key")


def rate_limit_write(request: Request) -> None:
    limit = int(os.getenv("RATE_LIMIT_PER_MIN", "60"))
    client = request.client.host if request.client else "unknown"
    if not write_limiter.allow(client, limit):
        raise svc.Problem(429, "Rate limit exceeded")


class KeyCreate(BaseModel):
    name: str


class KeyView(BaseModel):
    id: int
    name: str
    key_prefix: str
    created_at: datetime
    revoked_at: datetime | None


class KeyCreatedView(KeyView):
    api_key: str


class Start(svc.Options):
    suite_id: int
    agent_url: str


class SuiteInput(BaseModel):
    yaml_text: str


class Health(BaseModel):
    status: str


class SuiteView(SuiteInput):
    id: int
    name: str


class RunView(BaseModel):
    id: int
    suite_id: int
    agent_url: str
    status: str
    is_baseline: bool
    metrics_json: dict
    config_json: dict
    suite_yaml: str | None = None
    started_at: datetime | None
    finished_at: datetime | None


@app.exception_handler(svc.Problem)
async def problem(request, exc):
    return JSONResponse({"error": str(exc)}, status_code=exc.status)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"error": str(exc)}, status_code=422)


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse({"error": "database record conflict"}, status_code=409)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    return JSONResponse({"error": "internal server error"}, status_code=500)


@app.get("/health", response_model=Health)
def health():
    return {"status": "ok"}


@app.post(
    "/keys",
    status_code=201,
    response_model=KeyCreatedView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def create_key(payload: KeyCreate, s: Session = Depends(session)):
    row, raw = svc.create_api_key(s, payload.name)
    return svc.record(row) | {"api_key": raw}


@app.get("/keys", response_model=list[KeyView], dependencies=[Depends(require_auth)])
def list_keys(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    s: Session = Depends(session),
):
    return [svc.record(v) for v in svc.list_api_keys(s, offset, limit)]


@app.delete(
    "/keys/{kid}",
    response_model=KeyView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def revoke_key(kid: int, s: Session = Depends(session)):
    return svc.record(svc.revoke_api_key(s, kid))


@app.post(
    "/suites",
    status_code=201,
    response_model=SuiteView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
async def add_suite(request: Request, s: Session = Depends(session)):
    content = request.headers.get("content-type", "")
    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            if int(raw_len) > MAX_YAML_BYTES:
                raise svc.Problem(413, "Suite payload exceeds 1 MiB limit")
        except ValueError:
            pass
    try:
        if "multipart/form-data" in content:
            async with request.form() as form:
                file = form.get("file")
                if not hasattr(file, "read"):
                    raise ValueError("Expected a file field")
                raw = await file.read()
                if len(raw) > MAX_YAML_BYTES:
                    raise svc.Problem(413, "Suite payload exceeds 1 MiB limit")
                text = raw.decode("utf-8")
        elif "application/json" in content:
            raw = await request.body()
            if len(raw) > MAX_YAML_BYTES:
                raise svc.Problem(413, "Suite payload exceeds 1 MiB limit")
            text = SuiteInput.model_validate(json.loads(raw.decode("utf-8"))).yaml_text
        else:
            raw = await request.body()
            if len(raw) > MAX_YAML_BYTES:
                raise svc.Problem(413, "Suite payload exceeds 1 MiB limit")
            text = raw.decode("utf-8")
        return svc.record(svc.save_suite(s, text))
    except svc.Problem:
        raise
    except (ValueError, ValidationError, UnicodeDecodeError) as exc:
        raise svc.Problem(422, str(exc)) from exc


@app.get("/suites", response_model=list[SuiteView], dependencies=[Depends(require_auth)])
def suites(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    s: Session = Depends(session),
):
    return [
        svc.record(v)
        for v in s.scalars(select(Suite).order_by(Suite.id.desc()).offset(offset).limit(limit))
    ]


@app.get("/suites/{sid}", response_model=SuiteView, dependencies=[Depends(require_auth)])
def suite(sid: int, s: Session = Depends(session)):
    return svc.record(svc.get(s, Suite, sid))


@app.delete(
    "/suites/{sid}",
    status_code=204,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def remove(sid: int, s: Session = Depends(session)):
    row = svc.get(s, Suite, sid)
    if s.scalar(select(Run.id).where(Run.suite_id == sid).limit(1)):
        raise svc.Problem(409, "Suite has run history")
    s.delete(row)
    s.commit()
    return Response(status_code=204)


@app.post(
    "/runs",
    status_code=202,
    response_model=RunView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def start(payload: Start, tasks: BackgroundTasks, s: Session = Depends(session)):
    row = svc.create_run(
        s,
        payload.suite_id,
        payload.agent_url,
        svc.Options(**payload.model_dump(exclude={"suite_id", "agent_url"})),
    )
    tasks.add_task(svc.execute, s.get_bind(), row.id)
    return svc.record(row)


@app.get("/runs", response_model=list[RunView], dependencies=[Depends(require_auth)])
def runs(
    suite_id: int | None = None,
    status: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    s: Session = Depends(session),
):
    q = select(Run).order_by(Run.id.desc())
    if suite_id is not None:
        q = q.where(Run.suite_id == suite_id)
    if status:
        q = q.where(Run.status == status)
    return [svc.record(v) for v in s.scalars(q.offset(offset).limit(limit))]


@app.get("/runs/{rid}", response_model=RunView, dependencies=[Depends(require_auth)])
def run(rid: int, s: Session = Depends(session)):
    return svc.record(svc.get(s, Run, rid))


@app.get("/runs/{rid}/results", dependencies=[Depends(require_auth)])
def results(
    rid: int,
    failed_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    s: Session = Depends(session),
):
    run = svc.get(s, Run, rid)
    yaml_source = run.suite_yaml or svc.get(s, Suite, run.suite_id).yaml_text
    spec = load_yaml(yaml_source)
    tags = {case.id: case.tags for case in spec.cases}
    q = select(CaseResult).where(CaseResult.run_id == rid)
    if failed_only:
        q = q.where(CaseResult.passed.is_(False))
    return [
        svc.record(v) | {"tags": tags.get(v.case_id, [])}
        for v in s.scalars(q.order_by(CaseResult.id).offset(offset).limit(limit))
    ]


@app.post(
    "/runs/{rid}/cancel",
    response_model=RunView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def cancel(rid: int, s: Session = Depends(session)):
    return svc.record(svc.cancel_run(s, rid))


@app.get("/runs/{rid}/events", dependencies=[Depends(require_auth)])
async def events(rid: int, s: Session = Depends(session)):
    row = svc.get(s, Run, rid)
    initial_status = row.status
    existing = list(
        s.scalars(select(CaseResult).where(CaseResult.run_id == rid).order_by(CaseResult.id))
    )
    yaml_source = row.suite_yaml or svc.get(s, Suite, row.suite_id).yaml_text
    spec = load_yaml(yaml_source)
    total = sum((row.config_json.get("trials") or c.trials) for c in spec.cases)

    async def stream():
        if initial_status in ("completed", "failed", "cancelled"):
            for idx, item in enumerate(existing, 1):
                payload = {
                    "type": "case_result",
                    "completed": idx,
                    "total": total,
                    "result": svc.record(item),
                }
                yield f"event: case_result\ndata: {json.dumps(payload, default=str)}\n\n"
            done = {"type": "done", "status": initial_status}
            yield f"event: done\ndata: {json.dumps(done)}\n\n"
            return

        q = svc.subscribe(rid)
        try:
            while True:
                try:
                    ev = await asyncio.to_thread(q.get, True, 1.0)
                except queue.Empty:
                    yield ": keepalive\n\n"
                    continue
                if ev is None:
                    break
                ev_type = ev.get("type", "message")
                yield f"event: {ev_type}\ndata: {json.dumps(ev, default=str)}\n\n"
                if ev_type == "done":
                    break
        finally:
            svc.unsubscribe(rid, q)

    return StreamingResponse(stream(), media_type="text/event-stream")


@app.get("/analytics", dependencies=[Depends(require_auth)])
def analytics(
    suite_id: int | None = None,
    limit: int = Query(30, ge=1, le=200),
    s: Session = Depends(session),
):
    return svc.analytics(s, suite_id, limit)


@app.post(
    "/runs/{rid}/baseline",
    response_model=RunView,
    dependencies=[Depends(require_auth), Depends(rate_limit_write)],
)
def baseline(rid: int, s: Session = Depends(session)):
    row = svc.get(s, Run, rid)
    svc.promote(s, row)
    s.commit()
    return svc.record(row)


@app.get("/runs/{rid}/report", dependencies=[Depends(require_auth)])
def report(
    rid: int,
    format: str = Query("json", pattern="^(json|markdown|html)$"),
    s: Session = Depends(session),
):
    data = svc.report(s, svc.get(s, Run, rid))
    if format == "markdown":
        return PlainTextResponse(svc.markdown(data))
    if format == "html":
        return HTMLResponse(svc.html_report(data))
    return data


@app.get("/compare", dependencies=[Depends(require_auth)])
def compare(a: int, b: int, s: Session = Depends(session)):
    row = svc.get(s, Run, b)
    return svc.compare(
        svc.get(s, Run, a),
        row,
        row.config_json.get("max_drop", 0.05),
        row.config_json.get("fail_on_regression", True),
        row.config_json.get("max_latency_increase_pct"),
        row.config_json.get("max_cost_increase_pct"),
    )

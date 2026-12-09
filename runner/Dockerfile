FROM python:3.11-slim AS builder
WORKDIR /build
COPY runner ./runner
RUN pip wheel --wheel-dir /wheels ./runner

FROM python:3.11-slim
RUN useradd --create-home --uid 10001 agent && mkdir -p /app /data && chown agent:agent /app /data
COPY --from=builder /wheels /wheels
RUN pip install --no-index --find-links=/wheels agentproof-runner && rm -rf /wheels
WORKDIR /app
COPY alembic.ini .
COPY runner/migrations runner/migrations
COPY examples/suites examples/suites
COPY scripts/seed.py scripts/seed.py
USER agent
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2)"
CMD ["sh","-c","alembic upgrade head && exec uvicorn agentproof.api:app --host 0.0.0.0 --port 8000"]

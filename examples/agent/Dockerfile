FROM python:3.11-slim AS builder
RUN pip wheel --wheel-dir /wheels fastapi==0.165.2 uvicorn==0.56.0
FROM python:3.11-slim
COPY --from=builder /wheels /wheels
RUN pip install --no-index --find-links=/wheels fastapi uvicorn && rm -rf /wheels && useradd --create-home --uid 10001 agent
WORKDIR /app
COPY examples/agent/app.py .
USER agent
EXPOSE 8100
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8100/health', timeout=2)"
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8100"]

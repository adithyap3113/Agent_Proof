import json
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from agentproof.adapter import AdapterError, invoke

GOOD = {"output": "hello", "tool_calls": [], "usage": {"tokens": 0, "cost_usd": 0}}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.server.inputs.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        payload = json.dumps(GOOD)
        if self.path == "/invalid":
            payload = "plain text"
        elif self.path == "/missing":
            payload = '{"output":"hello"}'
        elif self.path == "/slow":
            time.sleep(0.15)
        self.send_response(503 if self.path == "/error" else 200)
        self.end_headers()
        try:
            self.wfile.write(payload.encode())
        except BrokenPipeError:
            pass


@pytest.fixture
def server():
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.inputs = []
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}", server.inputs
        finally:
            server.shutdown()
            thread.join()


def test_success(server):
    url, inputs = server
    result = invoke(url, "hi")
    assert result.reply.output == "hello" and result.latency_ms > 0
    assert inputs == [{"input": "hi"}]


@pytest.mark.parametrize(
    "path,error",
    [("invalid", "non-JSON"), ("missing", "tool_calls"), ("slow", "timed out"), ("error", "503")],
)
def test_failure(server, path, error):
    url, inputs = server
    with pytest.raises(AdapterError, match=error):
        invoke(f"{url}/{path}", "hi", timeout=0.03 if path == "slow" else 1)
    assert inputs == [{"input": "hi"}]


def test_unreachable():
    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1", 0))
        with pytest.raises(AdapterError, match="unreachable"):
            invoke(f"http://127.0.0.1:{reserved.getsockname()[1]}", "hi")


def test_transient_connection_failure(server, monkeypatch):
    url, inputs = server
    original = socket.create_connection
    attempts = []

    def connect(address, *args, **kwargs):
        attempts.append(address)
        if len(attempts) == 1:
            raise ConnectionRefusedError("first connection refused")
        return original(address, *args, **kwargs)

    monkeypatch.setattr(socket, "create_connection", connect)
    result = invoke(url, "hi")
    assert result.reply.output == "hello" and inputs == [{"input": "hi"}]
    assert len(attempts) == 2

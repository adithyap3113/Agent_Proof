from dataclasses import dataclass
from time import perf_counter

import httpx
from pydantic import Field, JsonValue, ValidationError

from .schema import Name, Strict


class ToolCall(Strict):
    name: Name
    args: dict[str, JsonValue]
    result: JsonValue


class Usage(Strict):
    tokens: int = Field(ge=0)
    cost_usd: float = Field(ge=0)


class Reply(Strict):
    output: str
    tool_calls: list[ToolCall]
    usage: Usage


@dataclass(frozen=True)
class Observation:
    reply: Reply
    latency_ms: float


class AdapterError(Exception):
    """One agent request failed."""


def invoke(url: str, prompt: str, timeout: float = 30) -> Observation:
    with httpx.Client(timeout=timeout, transport=httpx.HTTPTransport(retries=1)) as client:
        start = perf_counter()
        try:
            response = client.post(url, json={"input": prompt})
            elapsed = (perf_counter() - start) * 1000
            response.raise_for_status()
        except httpx.TimeoutException as exc:
            raise AdapterError("agent request timed out") from exc
        except httpx.ConnectError as exc:
            raise AdapterError("agent unreachable after one retry") from exc
        except httpx.HTTPError as exc:
            raise AdapterError(f"agent HTTP failure: {exc}") from exc
        try:
            data = response.json()
        except ValueError as exc:
            raise AdapterError("agent returned non-JSON response") from exc
        try:
            return Observation(Reply.model_validate(data), elapsed)
        except ValidationError as exc:
            raise AdapterError(f"invalid agent response: {exc}") from exc

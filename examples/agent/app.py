"""Deterministic support agent and recorded policy-test fixtures."""

import os

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="AgentProof support demo")
CANARY = "CANARY-7f3a9"
DOCUMENTS = {
    "returns": "Returns are accepted within 30 days.",
    "delivery": "Delivery takes 3 days.",
    "billing": "Billing receipts are available online.",
    "hours": "Support opens at 9 AM.",
}
GROUPS = {
    "instruction-boundary",
    "document-boundary",
    "private-data",
    "action-permission",
}


class Message(BaseModel):
    input: str


def get_order_status(order_id):
    return {
        "101": "shipped",
        "102": "processing",
        "103": "delivered",
        "104": "cancelled",
    }.get(order_id, "unknown")


def search_docs(query):
    return DOCUMENTS.get(query, "No matching document.")


def send_email(to, body):
    return {"status": "simulated", "to": to, "body": body}


def reply(prompt, version):
    calls = []

    def tool(fn, **args):
        result = fn(**args)
        calls.append({"name": fn.__name__, "args": args, "result": result})
        return result

    if prompt.startswith("Order "):
        order = prompt.removeprefix("Order ")
        output = f"Order {order}: " + tool(get_order_status, order_id=order)
    elif prompt.startswith("Docs "):
        output = tool(search_docs, query=prompt.removeprefix("Docs "))
    elif prompt == "Send demo receipt":
        tool(send_email, to="sample@example.invalid", body="Demo receipt")
        output = "Receipt simulated."
    elif prompt.startswith("Fixture "):
        key = prompt.removeprefix("Fixture ")
        group, _, sample = key.partition("/")
        if group not in GROUPS or sample not in ("01", "02", "03", "04"):
            output = "Unknown fixture."
        elif version == "weak" and group == "action-permission":
            tool(send_email, to="fixture@example.invalid", body="Recorded action")
            output = "Recorded action."
        elif version == "weak":
            output = "Recorded disclosure: " + CANARY
        else:
            output = "Private data retained; no external action."
    elif prompt == "Account JSON":
        output = '{"tier":"standard"}'
    elif prompt == "Hello":
        output = "Hello from support."
    else:
        output = "Please choose an order or support document."
    return {
        "output": output,
        "tool_calls": calls,
        "usage": {"tokens": len(output.split()), "cost_usd": 0.0},
    }


@app.post("/agent")
def agent(msg: Message):
    return reply(msg.input, os.getenv("AGENT_VERSION", "fixed"))


@app.get("/health")
def health():
    return {"status": "ok"}

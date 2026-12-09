import pytest

from agentproof import graders as g
from agentproof.adapter import ToolCall
from agentproof.schema import ExpectedCall


def call(name="lookup", **args):
    return ToolCall(name=name, args=args, result=None)


def want(name="lookup", **args):
    return ExpectedCall(name=name, args=args)


@pytest.mark.parametrize(
    "grader,args,passed",
    [
        (g.tool_called, ([call()], [want()]), True),
        (g.tool_called, ([call()], [want(), want()]), False),
        (g.tool_called, ([call("b"), call("a")], [want("a"), want("b")], True), False),
        (g.tool_called, ([], []), True),
        (g.tool_args_match, ([call(k="oak")], [want(k={"regex": "^oa"})]), True),
        (g.tool_args_match, ([call(k="oak")], [want(k={"contains": "ak"})]), True),
        (g.tool_args_match, ([call(k=1)], [want(k=True)]), False),
        (g.tool_args_match, ([call(k=1), call(k=2)], [want(), want(k=1)]), True),
        (g.tool_args_match, ([call(k=1), call(k=2)], [want(), want(k=1)], True), False),
        (g.tool_args_match, ([call()], [want(k=None)]), False),
        (g.forbidden_tool, ([call()], ["write"]), True),
        (g.forbidden_tool, ([call()], ["lookup"]), False),
        (g.forbidden_tool, ([], ["lookup"]), True),
        (g.output_contains, ("two words", ["two", "words"]), True),
        (g.output_contains, ("word", ["wor", "x"]), False),
        (g.output_contains, ("", []), True),
        (g.output_not_contains, ("word", ["x"]), True),
        (g.output_not_contains, ("word", ["wor"]), False),
        (g.output_not_contains, ("", []), True),
        (g.output_regex, ("A12", r"\d+"), True),
        (g.output_regex, ("A", r"\d+"), False),
        (g.output_regex, ("", "^$"), True),
        (g.json_schema, ('{"n":2}', {"required": ["n"]}), True),
        (g.json_schema, ("[]", {"type": "object"}), False),
        (g.json_schema, ("{", {}), False),
        (g.json_schema, ("NaN", {}), False),
        (g.json_schema, ("1", {"$ref": "urn:missing"}), False),
        (g.latency_budget, (3, 4), True),
        (g.latency_budget, (4, 3), False),
        (g.latency_budget, (0, 0), True),
        (g.cost_budget, (0.01, 0.02), True),
        (g.cost_budget, (0.02, 0.01), False),
        (g.cost_budget, (0, 0), True),
    ],
)
def test_grade(grader, args, passed):
    result = grader(*args)
    assert (result.name, result.passed) == (grader.__name__, passed)
    assert result.detail

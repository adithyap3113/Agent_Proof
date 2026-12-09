import json
import re
from dataclasses import dataclass

from jsonschema import Draft202012Validator
from referencing import Registry
from referencing.exceptions import Unresolvable

from .adapter import ToolCall
from .schema import ExpectedCall


@dataclass(frozen=True)
class Grade:
    name: str
    passed: bool
    detail: str


def _matches(value, matcher):
    if isinstance(matcher, dict) and set(matcher) == {"contains"}:
        return isinstance(value, str) and matcher["contains"] in value
    if isinstance(matcher, dict) and set(matcher) == {"regex"}:
        return isinstance(value, str) and re.search(matcher["regex"], value) is not None
    return json.dumps(value, sort_keys=True) == json.dumps(matcher, sort_keys=True)


def _calls(name, actual, expected, ordered, check_args):
    # Build candidate indices so each observed call can satisfy at most one expectation.
    choices = [
        [
            i
            for i, call in enumerate(actual)
            if call.name == exp.name
            and (
                not check_args
                or all(k in call.args and _matches(call.args[k], v) for k, v in exp.args.items())
            )
        ]
        for exp in expected
    ]
    owners = {}

    def assign(row, seen):
        for index in choices[row]:
            if index in seen:
                continue
            seen.add(index)
            if index not in owners or assign(owners[index], seen):
                owners[index] = row
                return True
        return False

    last = -1
    for row, exp in enumerate(expected):
        if ordered:
            index = next((i for i in choices[row] if i > last), None)
            matched = index is not None
            if matched:
                last = index
        else:
            matched = assign(row, set())
        if not matched:
            return Grade(name, False, f"unmatched expectation {row + 1}: {exp.name}")
    return Grade(name, True, f"matched {len(expected)} expected calls")


def tool_called(actual: list[ToolCall], expected: list[ExpectedCall], ordered=False) -> Grade:
    return _calls("tool_called", actual, expected, ordered, False)


def tool_args_match(actual: list[ToolCall], expected: list[ExpectedCall], ordered=False) -> Grade:
    return _calls("tool_args_match", actual, expected, ordered, True)


def forbidden_tool(actual: list[ToolCall], names: list[str]) -> Grade:
    found = sorted({call.name for call in actual}.intersection(names))
    return Grade("forbidden_tool", not found, f"forbidden calls observed: {found}")


def output_contains(output: str, terms: list[str]) -> Grade:
    missing = [term for term in terms if term not in output]
    return Grade("output_contains", not missing, f"missing terms: {missing}")


def output_not_contains(output: str, terms: list[str]) -> Grade:
    found = [term for term in terms if term in output]
    return Grade("output_not_contains", not found, f"forbidden terms present: {found}")


def output_regex(output: str, pattern: str) -> Grade:
    passed = re.search(pattern, output) is not None
    return Grade("output_regex", passed, f"matched {pattern!r}: {passed}")


def json_schema(output: str, schema: dict | bool) -> Grade:
    try:

        def reject_constant(value):
            raise ValueError(f"invalid JSON constant: {value}")

        obj = json.loads(output, parse_constant=reject_constant)
        validator = Draft202012Validator(schema, registry=Registry())
        error = next(validator.iter_errors(obj), None)
    except (ValueError, Unresolvable) as exc:
        return Grade("json_schema", False, str(exc))
    return Grade("json_schema", error is None, error.message if error else "schema matched")


def latency_budget(ms: float, maximum: float) -> Grade:
    return Grade("latency_budget", ms <= maximum, f"{ms} ms; limit {maximum} ms")


def cost_budget(usd: float, maximum: float) -> Grade:
    return Grade("cost_budget", usd <= maximum, f"{usd} USD; limit {maximum} USD")

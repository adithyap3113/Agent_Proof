import pytest

from agentproof.schema import load_suite, load_yaml

BASE = "name: example\ndescription: sample\n"
CASE = "{id: one, input: hello, category: functional}"


@pytest.mark.parametrize(
    "text,problem",
    [
        ("[unterminated", "invalid YAML"),
        ("", "valid dictionary"),
        (BASE + "cases: []", "at least 1"),
        (BASE + "cases: [{category: functional, input: hi}]", "cases.0.id"),
        (BASE + f"cases: [{CASE}, {CASE}]", "duplicate case id"),
        (BASE + "cases: [{id: one, category: bad, input: hi}]", "category"),
        (BASE + "cases: [{id: one, category: functional, input: hi, expect: {typo: 3}}]", "typo"),
        (BASE + "defaults: {trials: 0}\ncases: [" + CASE + "]", "trials"),
        (BASE + "defaults: {expect: {output_regex: '['}}\ncases: [" + CASE + "]", "invalid regex"),
        (
            BASE + "defaults: {expect: {json_schema: {type: unknown}}}\ncases: [" + CASE + "]",
            "unknown",
        ),
        (
            BASE
            + "cases: [{id: one, category: functional, input: hi, title: '"
            + ("x" * 81)
            + "'}]",
            "80 characters",
        ),
    ],
)
def test_invalid(text, problem):
    with pytest.raises(ValueError, match=problem):
        load_yaml(text)


def test_defaults_and_file(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(
        BASE
        + """
defaults: {trials: 2, tags: [demo], expect: {cost_usd_max: 1, ordered: true}}
cases:
- {id: first, input: hi, category: functional}
- {id: second, input: hi, category: functional, trials: 3, expect: {ordered: false}}
"""
    )
    first, second = load_suite(path).cases
    assert first.trials == 2 and first.tags == ["demo"] and first.expect.ordered
    assert second.trials == 3 and second.expect.cost_usd_max == 1 and not second.expect.ordered


def test_minimal():
    case = load_yaml(BASE + "cases: [" + CASE + "]").cases[0]
    assert case.trials == 1 and case.expect.tool_calls == []
    assert case.title is None and case.description is None


def test_optional_title_and_description():
    case = load_yaml(
        BASE
        + "cases:\n"
        + "- id: one\n"
        + "  title: Check greeting response\n"
        + "  description: Verifies the agent replies politely to a basic greeting.\n"
        + "  category: functional\n"
        + "  input: hello\n"
    ).cases[0]
    assert case.title == "Check greeting response"
    assert case.description == "Verifies the agent replies politely to a basic greeting."

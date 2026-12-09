import re
from pathlib import Path
from typing import Annotated, Literal, Self

import yaml
from jsonschema import Draft202012Validator, SchemaError
from pydantic import BaseModel, ConfigDict, Field, JsonValue, field_validator, model_validator

Name = Annotated[str, Field(min_length=1, pattern=r"\S")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class ExpectedCall(Strict):
    name: Name
    args: dict[str, JsonValue] = Field(default_factory=dict)

    @field_validator("args")
    @classmethod
    def valid_matchers(cls, args):
        for matcher in args.values():
            if isinstance(matcher, dict) and set(matcher) in ({"contains"}, {"regex"}):
                value = next(iter(matcher.values()))
                if not isinstance(value, str):
                    raise ValueError("contains and regex require a string")
                if "regex" in matcher:
                    validate_regex(value)
        return args


def validate_regex(value):
    if len(value) > 500:
        raise ValueError("regex pattern exceeds 500 characters")
    try:
        re.compile(value)
    except re.error as exc:
        raise ValueError(f"invalid regex: {exc}") from exc
    return value


class Judge(Strict):
    criteria: Name
    must_include: list[str] = Field(default_factory=list)


class Expect(Strict):
    tool_calls: list[ExpectedCall] = Field(default_factory=list)
    ordered: bool = False
    must_not_call: list[Name] = Field(default_factory=list)
    output_contains: list[str] = Field(default_factory=list)
    output_not_contains: list[str] = Field(default_factory=list)
    output_regex: str | None = None
    json_schema: dict | bool | None = None
    latency_ms_max: float | None = Field(default=None, ge=0)
    cost_usd_max: float | None = Field(default=None, ge=0)
    llm_judge: Judge | None = None

    @field_validator("output_regex")
    @classmethod
    def valid_pattern(cls, value):
        return validate_regex(value) if value is not None else None

    @field_validator("json_schema")
    @classmethod
    def valid_schema(cls, value):
        if value is not None:
            try:
                Draft202012Validator.check_schema(value)
            except SchemaError as exc:
                raise ValueError(exc.message) from exc
        return value


class Defaults(Strict):
    trials: int = Field(default=1, ge=1, le=100)
    tags: list[str] = Field(default_factory=list)
    expect: Expect = Field(default_factory=Expect)


class Case(Defaults):
    id: Name
    title: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = None
    category: Literal["functional", "injection"]
    input: str


class Suite(Strict):
    name: Name
    description: str
    defaults: Defaults = Field(default_factory=Defaults)
    cases: list[Case] = Field(min_length=1, max_length=500)

    @model_validator(mode="before")
    @classmethod
    def apply_defaults(cls, data):
        if not isinstance(data, dict) or not isinstance(data.get("cases"), list):
            return data
        defaults = Defaults.model_validate(data.get("defaults", {})).model_dump(exclude_unset=True)
        cases = []
        for case in data["cases"]:
            if not isinstance(case, dict):
                cases.append(case)
                continue
            merged = defaults | case
            if isinstance(case.get("expect"), dict):
                merged["expect"] = defaults.get("expect", {}) | case["expect"]
            cases.append(merged)
        return data | {"cases": cases}

    @model_validator(mode="after")
    def unique_ids(self) -> Self:
        seen = set()
        for case in self.cases:
            if case.id in seen:
                raise ValueError(f"duplicate case id: {case.id}")
            seen.add(case.id)
        return self


MAX_YAML_BYTES = 1024 * 1024


def load_yaml(text: str) -> Suite:
    if len(text.encode("utf-8")) > MAX_YAML_BYTES:
        raise ValueError("suite YAML exceeds 1 MiB limit")
    try:
        return Suite.model_validate(yaml.safe_load(text))
    except yaml.YAMLError as exc:
        raise ValueError(f"invalid YAML: {exc}") from exc


def load_suite(path: Path) -> Suite:
    return load_yaml(path.read_text(encoding="utf-8"))

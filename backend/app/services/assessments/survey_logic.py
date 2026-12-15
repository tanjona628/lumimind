from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any


OPERATORS = {
    "==",
    "!=",
    ">",
    "<",
    ">=",
    "<=",
    "contains",
    "not_contains",
    "includes",
    "not_includes",
    "regex",
}
MAX_CONDITION_DEPTH = 8
MAX_CONDITION_RULES = 100
MAX_REGEX_LENGTH = 128
MAX_REGEX_INPUT_LENGTH = 2048
_NESTED_QUANTIFIER = re.compile(r"\([^()]*[+*{][^()]*\)[+*{]")


def _is_group(node: Mapping[str, Any]) -> bool:
    return "rules" in node


def _has_answer(value: Any) -> bool:
    if value is None or value == "":
        return False
    if isinstance(value, dict):
        return any(_has_answer(item) for item in value.values())
    if isinstance(value, list):
        return any(_has_answer(item) for item in value)
    return True


def _number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if result == result and abs(result) != float("inf") else None


def validate_regex_pattern(pattern: Any) -> bool:
    if not isinstance(pattern, str) or not pattern or len(pattern) > MAX_REGEX_LENGTH:
        return False
    if _NESTED_QUANTIFIER.search(pattern):
        return False
    try:
        re.compile(pattern)
    except re.error:
        return False
    return True


def evaluate_rule(rule: Mapping[str, Any], answers: Mapping[str, Any]) -> bool:
    source = rule.get("source")
    answer = answers.get(source) if isinstance(source, str) else None
    if not _has_answer(answer):
        return False

    operator = rule.get("op")
    expected = rule.get("value")
    if operator == "==":
        if _number(answer) is not None and _number(expected) is not None:
            return _number(answer) == _number(expected)
        return type(answer) is type(expected) and answer == expected
    if operator == "!=":
        if _number(answer) is not None and _number(expected) is not None:
            return _number(answer) != _number(expected)
        return type(answer) is not type(expected) or answer != expected
    if operator in {">", "<", ">=", "<="}:
        actual_number = _number(answer)
        expected_number = _number(expected)
        if actual_number is None or expected_number is None:
            return False
        return {
            ">": actual_number > expected_number,
            "<": actual_number < expected_number,
            ">=": actual_number >= expected_number,
            "<=": actual_number <= expected_number,
        }[operator]
    if operator in {"contains", "not_contains"}:
        if not isinstance(answer, str) or not isinstance(expected, str):
            return False
        found = expected in answer
        return found if operator == "contains" else not found
    if operator in {"includes", "not_includes"}:
        if not isinstance(answer, list):
            return False
        found = expected in answer
        return found if operator == "includes" else not found
    if operator == "regex":
        if (
            not isinstance(answer, str)
            or len(answer) > MAX_REGEX_INPUT_LENGTH
            or not validate_regex_pattern(expected)
        ):
            return False
        return re.search(expected, answer) is not None
    return False


def evaluate_condition(condition: Mapping[str, Any], answers: Mapping[str, Any]) -> bool:
    rules = condition.get("rules")
    logic = condition.get("logic")
    if not isinstance(rules, list) or not rules or logic not in {"AND", "OR"}:
        return False

    results = []
    for rule in rules:
        if not isinstance(rule, Mapping):
            return False
        results.append(
            evaluate_condition(rule, answers) if _is_group(rule) else evaluate_rule(rule, answers)
        )
    return all(results) if logic == "AND" else any(results)


def visible_survey_items(
    groups: Sequence[Mapping[str, Any]],
    answers: Mapping[str, Any],
) -> tuple[set[str], set[str], dict[str, Any]]:
    visible_group_ids: set[str] = set()
    visible_question_ids: set[str] = set()
    visible_answers: dict[str, Any] = {}

    all_questions = [
        question
        for group in groups
        for question in (group.get("questions") or [])
    ]
    questions_by_id = {
        question.get("id"): question
        for question in all_questions
        if isinstance(question.get("id"), str)
    }

    for group in groups:
        group_condition = group.get("visibleIf") or group.get("visible_if")
        if group_condition and not evaluate_condition(group_condition, visible_answers):
            continue
        group_id = group.get("id")
        if isinstance(group_id, str):
            visible_group_ids.add(group_id)
        for question in group.get("questions") or []:
            question_id = question.get("id")
            if not isinstance(question_id, str):
                continue
            answer_value = answers.get(question_id)
            if question_id not in answers:
                field_ids = [
                    item.get("id")
                    for item in (question.get("subQuestions") or [])
                    + (question.get("matrixRows") or [])
                    if isinstance(item, Mapping)
                ]
                field_values = {
                    field_id: answers[f"{question_id}::{field_id}"]
                    for field_id in field_ids
                    if isinstance(field_id, str)
                    and f"{question_id}::{field_id}" in answers
                }
                if field_values:
                    answer_value = field_values
            question_condition = question.get("visibleIf")
            if question_condition:
                is_visible = evaluate_condition(question_condition, visible_answers)
            else:
                legacy_source = question.get("showIfQuestionId")
                legacy_value = question.get("showIfValue")
                source_answer = visible_answers.get(legacy_source)
                source_question = questions_by_id.get(legacy_source, {})
                selected_option = next(
                    (
                        option
                        for option in source_question.get("options", [])
                        if option.get("id") == source_answer
                    ),
                    None,
                )
                is_visible = not legacy_source or (
                    legacy_source in visible_answers
                    and (
                        source_answer == legacy_value
                        or (selected_option is not None and selected_option.get("label") == legacy_value)
                    )
                )
            if not is_visible:
                continue
            visible_question_ids.add(question_id)
            if question_id in answers or answer_value is not None:
                visible_answers[question_id] = answer_value

    return visible_group_ids, visible_question_ids, visible_answers


def validate_condition(
    condition: Mapping[str, Any],
    allowed_sources: set[str],
    *,
    depth: int = 0,
    rule_count: list[int] | None = None,
) -> str | None:
    count = rule_count if rule_count is not None else [0]
    if depth > MAX_CONDITION_DEPTH:
        return "La logique conditionnelle est trop imbriquée."
    rules = condition.get("rules")
    logic = condition.get("logic")
    if logic not in {"AND", "OR"} or not isinstance(rules, list) or not rules:
        return "Une règle conditionnelle doit contenir au moins une condition."
    if len(rules) > 50:
        return "Une règle conditionnelle ne peut contenir plus de 50 conditions."

    for rule in rules:
        count[0] += 1
        if count[0] > MAX_CONDITION_RULES:
            return "La logique conditionnelle contient trop de conditions."
        if not isinstance(rule, Mapping):
            return "Une condition est invalide."
        if _is_group(rule):
            error = validate_condition(rule, allowed_sources, depth=depth + 1, rule_count=count)
            if error:
                return error
            continue
        source = rule.get("source")
        operator = rule.get("op")
        value = rule.get("value")
        if not isinstance(source, str) or source not in allowed_sources:
            return "Une condition doit cibler une question précédente."
        if not isinstance(operator, str) or operator not in OPERATORS:
            return "Un opérateur conditionnel est invalide."
        if operator in {"contains", "not_contains", "regex"} and not isinstance(value, str):
            return "Cet opérateur attend une valeur textuelle."
        if isinstance(value, str) and len(value) > 2000:
            return "Une valeur de condition est trop longue."
        if operator == "regex" and not validate_regex_pattern(value):
            return "L’expression régulière est invalide ou trop complexe."
    return None

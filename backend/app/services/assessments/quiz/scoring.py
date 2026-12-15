from __future__ import annotations

import math

from decimal import Decimal, InvalidOperation

from typing import Any

from app.config import settings

from app.models.entities import Quiz, QuizPublicationCycle



def _question_is_correct(question: dict[str, Any], actual: Any) -> bool:
    question_type = question.get("type")
    expected = question.get("correctOptionIds", [])
    if question_type == "FORM":
        fields = question.get("formFields") or []
        if not isinstance(actual, dict) or not fields:
            return False
        if set(actual) != {field["id"] for field in fields}:
            return False
        return all(_form_field_is_correct(field, actual.get(field["id"])) for field in fields)
    if question_type in {"SINGLE_CHOICE", "VISUAL_IDENTIFICATION", "TRUE_FALSE", "DROPDOWN"}:
        return isinstance(actual, str) and actual in expected
    if question_type == "MULTIPLE_CHOICE":
        return (
            isinstance(actual, list)
            and all(isinstance(value, str) for value in actual)
            and set(actual) == set(expected)
        )
    if question_type in {"SHORT_TEXT", "LONG_TEXT", "FILL_IN_THE_BLANK", "DATE"}:
        return (
            isinstance(actual, str)
            and actual.strip().casefold()
            == str(question.get("correctAnswer", "")).strip().casefold()
        )
    if question_type in {"NUMERIC", "RATING", "NPS"}:
        try:
            return Decimal(str(actual)) == Decimal(str(question.get("correctAnswer", "")))
        except (InvalidOperation, TypeError, ValueError):
            return False
    if question_type == "RANKING":
        return isinstance(actual, list) and actual in (
            [option["id"] for option in question.get("options", [])],
            [option["label"] for option in question.get("options", [])],
        )
    if question_type == "MATRIX":
        expected_matrix = question.get("correctMatrix", {})
        return isinstance(actual, dict) and bool(expected_matrix) and actual == expected_matrix
    return False

def _form_field_is_correct(field: dict[str, Any], actual: Any) -> bool:
    expected = field["correctAnswer"]
    if not isinstance(actual, str):
        return False
    if field["type"] == "NUMBER":
        try:
            return Decimal(actual) == Decimal(expected)
        except (InvalidOperation, TypeError, ValueError):
            return False
    return actual.strip() == expected.strip()

def _feedback_incorrect_avec_bonne_reponse(question: dict[str, Any]) -> str:
    feedback = str(question.get("feedbackIncorrect") or "").strip()
    question_type = question.get("type")
    options = question.get("options") or []

    if question_type == "FORM":
        answers = [
            f"{field['label'].strip()} : {field['correctAnswer'].strip()}"
            for field in question.get("formFields") or []
        ]
    elif question_type == "MATRIX":
        rows = {str(row.get("id")): str(row.get("label") or "").strip()
                for row in question.get("matrixRows") or []}
        columns = {str(column.get("id")): str(column.get("label") or "").strip()
                   for column in question.get("matrixColumns") or []}
        correct_matrix = question.get("correctMatrix") or {}
        answers = [
            f"{rows[row_id]} → {columns[column_id]}"
            for row_id, column_id in correct_matrix.items()
            if rows.get(str(row_id)) and columns.get(str(column_id))
        ]
    elif question_type == "RANKING":
        answers = [str(option.get("label") or "").strip() for option in options]
        answers = [answer for answer in answers if answer]
    else:
        correct_ids = set(question.get("correctOptionIds") or [])
        answers = [
            str(option.get("label") or "").strip()
            for option in options
            if option.get("id") in correct_ids and str(option.get("label") or "").strip()
        ]
        if not answers:
            answer = str(question.get("correctAnswer") or "").strip()
            answers = [answer] if answer else []

    if not answers:
        return feedback
    correction = (
        f"La bonne réponse est « {answers[0]} »."
        if len(answers) == 1
        else f"Les bonnes réponses sont : {', '.join(f'« {answer} »' for answer in answers)}."
    )
    return " ".join(part for part in (feedback, correction) if part)

def _quiz_question_points(
    quiz: Quiz | QuizPublicationCycle,
    answers: dict[str, Any],
) -> list[tuple[dict[str, Any], float, bool]]:
    settings = quiz.settings or {}
    random_points = settings.get("questionPoints", {})
    weighted_points: list[tuple[dict[str, Any], float, bool]] = []
    for question in quiz.questions:
        question_id = question["id"]
        correct = _question_is_correct(question, answers.get(question_id))
        points = (
            float(random_points.get(question_id, 0))
            if settings.get("scoreMode") == "RANDOM"
            else float(question.get("points", 0))
        )
        weighted_points.append((question, max(points, 0.0), correct))

    total_points = sum(points for _, points, _ in weighted_points)
    if total_points <= 0 and weighted_points:
        total_points = float(len(weighted_points))
        weighted_points = [(question, 1.0, correct) for question, _, correct in weighted_points]
    return weighted_points

def _score_quiz(quiz: Quiz, answers: dict[str, Any]) -> float:
    weighted_points = _quiz_question_points(quiz, answers)
    total_points = sum(points for _, points, _ in weighted_points)
    earned = sum(
        _question_earned_points(
            question,
            answers.get(str(question["id"])),
            points,
            correct,
        )
        for question, points, correct in weighted_points
    )
    settings = quiz.settings or {}
    max_score = float(settings.get("maxScore", 20))
    return round(max_score * earned / total_points, 2) if total_points else 0.0

def _question_earned_points(
    question: dict[str, Any],
    answer: Any,
    possible_points: float,
    correct: bool,
) -> float:
    if question.get("type") == "FORM":
        return sum(
            field_result["points_obtenus"]
            for field_result in _form_field_results(question, answer, possible_points)
        )
    if question.get("type") == "SINGLE_CHOICE" and isinstance(answer, str):
        for option in question.get("options") or []:
            if not isinstance(option, dict):
                continue
            option_id = str(option.get("id") or "")
            option_label = str(option.get("label") or option.get("texte") or option_id)
            if answer not in {option_id, option_label} or "earnedPoints" not in option:
                continue
            earned_points = option["earnedPoints"]
            if (
                isinstance(earned_points, bool)
                or not isinstance(earned_points, (int, float))
                or not math.isfinite(earned_points)
                or earned_points < 0
                or earned_points > possible_points
            ):
                raise ValueError(f"Points obtenus invalides pour la question {question.get('id')}.")
            return float(earned_points)
    return possible_points if correct else 0.0

def _form_field_results(
    question: dict[str, Any],
    answer: Any,
    possible_points: float,
) -> list[dict[str, Any]]:
    fields = question.get("formFields") or []
    if not fields:
        return []
    actual = answer if isinstance(answer, dict) else {}
    points_per_field = Decimal(str(possible_points)) / Decimal(len(fields))
    results = []
    for field in fields:
        correct = _form_field_is_correct(field, actual.get(field["id"]))
        response = actual.get(field["id"])
        results.append({
            "id": str(field["id"]),
            "label": str(field["label"]),
            "reussie": correct,
            "points_obtenus": float(points_per_field if correct else Decimal("0")),
            "points_possibles": float(points_per_field),
            "reponse": "" if response is None else str(response),
            "reponse_correcte": str(field.get("correctAnswer") or ""),
        })
    return results

def _quiz_question_tracking(
    quiz: Quiz | QuizPublicationCycle,
    answers: dict[str, Any],
) -> list[dict[str, Any]]:
    result = []
    for question, possible_points, correct in _quiz_question_points(quiz, answers):
        prompt = question.get("title") or question.get("enonce") or question.get("question") or ""
        answer = answers.get(str(question["id"]))
        result.append(
            {
                "id": str(question["id"]),
                "enonce": str(prompt),
                "reussie": correct,
                "points_obtenus": _question_earned_points(
                    question,
                    answer,
                    possible_points,
                    correct,
                ),
                "reponse": _format_tracking_answer(question, answer),
                "reponse_correcte": _format_tracking_correct_answer(question),
            }
        )
    return result

def _tracking_option_labels(question: dict[str, Any]) -> dict[str, str]:
    options = question.get("options") or []
    visual = question.get("type") == "VISUAL_IDENTIFICATION"
    return {
        str(option.get("id")): str(
            option.get("label")
            or option.get("texte")
            or (f"Image {index + 1}" if visual else option.get("id"))
        )
        for index, option in enumerate(options)
        if isinstance(option, dict) and option.get("id") is not None
    }

def _format_tracking_correct_answer(question: dict[str, Any]) -> str:
    option_labels = _tracking_option_labels(question)

    question_type = question.get("type")
    if question_type == "FORM":
        return "; ".join(
            f"{field['label']}: {field['correctAnswer']}"
            for field in question.get("formFields") or []
        ) or "Aucune réponse"
    if question_type == "MATRIX":
        rows = {
            str(row.get("id")): str(row.get("label") or row.get("texte") or row.get("id"))
            for row in question.get("matrixRows") or []
            if isinstance(row, dict) and row.get("id") is not None
        }
        columns = {
            str(column.get("id")): str(column.get("label") or column.get("texte") or column.get("id"))
            for column in question.get("matrixColumns") or []
            if isinstance(column, dict) and column.get("id") is not None
        }
        correct_matrix = question.get("correctMatrix") or {}
        return "; ".join(
            f"{rows.get(str(row_id), str(row_id))} : {columns.get(str(column_id), str(column_id))}"
            for row_id, column_id in correct_matrix.items()
        ) or "Aucune réponse"

    if question_type in {
        "SINGLE_CHOICE",
        "TRUE_FALSE",
        "DROPDOWN",
        "MULTIPLE_CHOICE",
        "VISUAL_IDENTIFICATION",
    }:
        correct_ids = question.get("correctOptionIds") or []
        labels = [option_labels[str(option_id)] for option_id in correct_ids if str(option_id) in option_labels]
        if labels:
            return ", ".join(labels)

    correct_answer = question.get("correctAnswer")
    if correct_answer not in (None, ""):
        if isinstance(correct_answer, list):
            return ", ".join(str(value) for value in correct_answer)
        return str(correct_answer)

    reponse_correcte = question.get("reponse_correcte")
    if isinstance(reponse_correcte, list):
        return ", ".join(str(value) for value in reponse_correcte)
    return str(reponse_correcte or "")

def _format_tracking_answer(question: dict[str, Any], answer: Any) -> str:
    if answer is None:
        return "Aucune réponse"

    option_labels = _tracking_option_labels(question)

    def label(value: Any) -> str:
        key = str(value)
        return option_labels.get(key, key)

    if question.get("type") == "FORM" and isinstance(answer, dict):
        labels = {
            field["id"]: field["label"]
            for field in question.get("formFields") or []
        }
        return "; ".join(
            f"{labels.get(field_id, field_id)}: {value}"
            for field_id, value in answer.items()
        ) or "Aucune réponse"

    if isinstance(answer, list):
        return ", ".join(label(value) for value in answer) or "Aucune réponse"
    if isinstance(answer, dict):
        rows = {
            str(row.get("id")): str(row.get("label") or row.get("texte") or row.get("id"))
            for row in question.get("matrixRows") or []
            if isinstance(row, dict) and row.get("id") is not None
        }
        columns = {
            str(column.get("id")): str(column.get("label") or column.get("texte") or column.get("id"))
            for column in question.get("matrixColumns") or []
            if isinstance(column, dict) and column.get("id") is not None
        }
        return "; ".join(
            f"{rows.get(str(row_id), str(row_id))} : {columns.get(str(column_id), str(column_id))}"
            for row_id, column_id in answer.items()
        ) or "Aucune réponse"
    return label(answer)

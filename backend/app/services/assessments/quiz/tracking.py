from __future__ import annotations

from datetime import datetime, timezone

from typing import Any

from app.models.entities import Quiz, QuizAttempt, QuizPublicationCycle

from app.services.assessments.quiz.scoring import _quiz_question_tracking



def _utc_naive_datetime(value: datetime | None) -> datetime:
    if value is None:
        raise ValueError("Une date de tentative est requise pour le suivi.")
    return (
        value.astimezone(timezone.utc).replace(tzinfo=None)
        if value.tzinfo
        else value
    )

def _effective_quiz_grade(
    attempts: list[QuizAttempt], grading_method: str
) -> tuple[float, QuizAttempt]:
    if grading_method == "HIGHEST":
        attempt = max(attempts, key=lambda item: (float(item.note_sur_20), item.soumise_le))
        return float(attempt.note_sur_20), attempt
    if grading_method == "FIRST":
        attempt = min(attempts, key=lambda item: item.soumise_le)
        return float(attempt.note_sur_20), attempt
    if grading_method == "AVERAGE":
        latest = max(attempts, key=lambda item: item.soumise_le)
        average = sum(float(item.note_sur_20) for item in attempts) / len(attempts)
        return round(average, 2), latest
    attempt = max(attempts, key=lambda item: item.soumise_le)
    return float(attempt.note_sur_20), attempt

def _effective_question_tracking(
    quiz: Quiz | QuizPublicationCycle,
    attempts: list[QuizAttempt],
    grading_method: str,
) -> list[dict[str, Any]]:
    if not attempts:
        return []
    _, selected_attempt = _effective_quiz_grade(attempts, grading_method)
    return _quiz_question_tracking(quiz, selected_attempt.reponses)

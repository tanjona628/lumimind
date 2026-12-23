from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException

from sqlalchemy import func, select

from sqlalchemy.orm import Session

from app.models.entities import Course, Quiz, QuizAttempt, User

from app.services.courses.course_publication_service import learner_has_course_access



def _quiz_has_access(db: Session, quiz: Quiz, user: User) -> bool:
    if quiz.assignations:
        return any(
            assignment.utilisateur_id == user.id
            or (user.matricule and assignment.matricule == user.matricule)
            for assignment in quiz.assignations
        )
    if quiz.cours_id:
        course = db.get(Course, quiz.cours_id)
        return course is not None and learner_has_course_access(course, user)
    return False

def _quiz_currently_available(quiz: Quiz) -> bool:
    now = datetime.now(timezone.utc)
    if quiz.date_fin_publication is not None:
        end_date = quiz.date_fin_publication
        end_date = (
            end_date.replace(tzinfo=timezone.utc)
            if end_date.tzinfo is None
            else end_date.astimezone(timezone.utc)
        )
        if now >= end_date:
            return False

    start = (quiz.settings or {}).get("availableFrom")
    end = (quiz.settings or {}).get("availableUntil")
    for value, comparison in ((start, "start"), (end, "end")):
        if not value:
            continue
        date = datetime.fromisoformat(str(value))
        date = date.replace(tzinfo=timezone.utc) if date.tzinfo is None else date.astimezone(timezone.utc)
        if comparison == "start" and now < date:
            return False
        if comparison == "end" and now >= date:
            return False
    return True

def _ensure_attempts_remaining(db: Session, quiz: Quiz, user: User) -> None:
    from app.services.assessments.quiz.publication import cycle_publication_actif

    cycle = cycle_publication_actif(db, quiz)
    cycle_id = cycle.id if cycle is not None else None
    attempts_used = db.scalar(
        select(func.count(QuizAttempt.id)).where(
            QuizAttempt.quiz_id == quiz.id,
            QuizAttempt.utilisateur_id == user.id,
            QuizAttempt.cycle_publication_id == cycle_id,
        )
    ) or 0
    attempts_allowed = (quiz.settings or {}).get("attemptsAllowed", 1)
    if attempts_used >= attempts_allowed:
        raise HTTPException(
            status_code=409,
            detail="Le nombre de tentatives autorisé pour ce QCM est atteint.",
        )

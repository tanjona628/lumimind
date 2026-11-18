import secrets
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Quiz, QuizAssignment
from app.schemas.entities import QuizPublicationScheduleUpdate


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _prepare_random_question_points(quiz: Quiz) -> None:
    settings = dict(quiz.settings or {})
    if settings.get("scoreMode") != "RANDOM" or settings.get("questionPoints"):
        return
    questions = quiz.questions or []
    if not questions:
        return
    raw_points = [secrets.randbelow(1_000_000) + 1 for _ in questions]
    total = sum(raw_points)
    points = [round(20 * value / total, 4) for value in raw_points[:-1]]
    points.append(round(20 - sum(points), 4))
    settings["questionPoints"] = {
        question["id"]: point for question, point in zip(questions, points)
    }
    quiz.settings = settings


def update_quiz_schedule(
    db: Session,
    quiz_id: str,
    manager_id: str,
    schedule: QuizPublicationScheduleUpdate,
    assignees: list[dict[str, str | None]],
) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cree_par != manager_id:
        raise ValueError("Quiz introuvable ou vous n'en êtes pas le créateur.")
    if quiz.statut == "PUBLIE":
        raise ValueError("Un quiz déjà publié ne peut pas être reprogrammé.")

    publication_date = schedule.date_publication_prevue
    if publication_date is not None:
        publication_date = _utc(publication_date)
        if publication_date <= datetime.now(timezone.utc):
            raise ValueError("La publication programmée doit être dans le futur.")
        if quiz.statut not in {"VALIDE_N1", "PLANIFIE"}:
            raise ValueError("Le quiz doit être validé avant de programmer sa publication.")
        if not assignees:
            raise ValueError("Assignez au moins un destinataire avant la publication.")
        quiz.statut = "PLANIFIE"
    elif quiz.statut == "PLANIFIE":
        quiz.statut = "VALIDE_N1"

    quiz.date_publication_prevue = publication_date
    settings = dict(quiz.settings or {})
    settings.update(
        assignedUserIds=schedule.assignedUserIds,
        assignedGroupIds=schedule.assignedGroupIds,
        allUsers=schedule.allUsers,
        excludedUserIds=schedule.excludedUserIds,
    )
    quiz.settings = settings
    quiz.assignations.clear()
    db.flush()
    quiz.assignations = [
        QuizAssignment(
            utilisateur_id=str(assignee["id"]),
            matricule=assignee.get("matricule"),
            nom=str(assignee.get("nom") or ""),
        )
        for assignee in assignees
    ]
    db.commit()
    db.refresh(quiz)
    return quiz


def publish_quiz_now(db: Session, quiz_id: str) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise ValueError("Quiz introuvable.")
    if quiz.statut not in {"VALIDE_N1", "PLANIFIE"}:
        raise ValueError("Le quiz doit être validé avant sa publication.")
    if not quiz.questions:
        raise ValueError("Un quiz doit contenir au moins une question.")
    if not quiz.assignations:
        raise ValueError("Assignez au moins un destinataire avant la publication.")

    _prepare_random_question_points(quiz)
    quiz.statut = "PUBLIE"
    quiz.publie_le = datetime.now(timezone.utc)
    quiz.date_publication_prevue = None
    db.commit()
    db.refresh(quiz)
    return quiz


def publish_due_quizzes(db: Session, now: datetime | None = None) -> int:
    due_at = _utc(now or datetime.now(timezone.utc))
    quizzes = db.scalars(
        select(Quiz).where(
            Quiz.statut == "PLANIFIE",
            Quiz.date_publication_prevue.is_not(None),
            Quiz.date_publication_prevue <= due_at,
        )
    ).all()
    for quiz in quizzes:
        _prepare_random_question_points(quiz)
        quiz.statut = "PUBLIE"
        quiz.publie_le = quiz.date_publication_prevue
        quiz.date_publication_prevue = None
    db.commit()
    return len(quizzes)

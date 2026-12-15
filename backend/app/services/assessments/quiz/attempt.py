from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Quiz, QuizAttempt, QuizAttemptSession


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def finaliser_tentatives_quiz_expirees(
    db: Session,
    now: datetime | None = None,
    *,
    grace: timedelta = timedelta(seconds=60),
) -> int:
    current_time = _utc(now or datetime.now(timezone.utc))
    sessions = db.execute(
        select(QuizAttemptSession, Quiz)
        .join(Quiz, Quiz.id == QuizAttemptSession.quiz_id)
        .where(QuizAttemptSession.soumise_le.is_(None))
    ).all()
    finalisees = 0
    for session, quiz in sessions:
        if quiz.duree_minutes is None:
            continue
        deadline = _utc(session.demarree_le) + timedelta(minutes=quiz.duree_minutes)
        if current_time < deadline + grace:
            continue

        db.add(
            QuizAttempt(
                quiz_id=quiz.id,
                utilisateur_id=session.utilisateur_id,
                cycle_publication_id=session.cycle_publication_id,
                reponses={},
                note_sur_20=0,
                soumise_le=deadline,
            )
        )
        session.soumise_le = deadline
        finalisees += 1

    if finalisees:
        db.commit()
    return finalisees

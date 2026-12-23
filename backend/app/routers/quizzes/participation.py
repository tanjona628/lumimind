from __future__ import annotations

from datetime import datetime, timedelta, timezone

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from sqlalchemy import func, select

from sqlalchemy.orm import Session

from app.core.base import obtenir_session

from app.models.entities import Quiz, QuizAttempt, QuizAttemptSession, User

from app.routers.courses.dependencies import current_user

from app.schemas.entities import QuizAttemptRead, QuizAttemptSessionRead, QuizAttemptSubmissionRead, QuizRead

from app.services.assessments.quiz.attempt import finaliser_tentatives_quiz_expirees

from app.services.assessments.quiz.publication import cycle_publication_actif

from .dependencies import allow_user

from app.services.assessments.quiz.access import _ensure_attempts_remaining, _quiz_currently_available, _quiz_has_access

from app.services.assessments.quiz.representation import _read_quiz

from app.services.assessments.quiz.scoring import (_feedback_incorrect_avec_bonne_reponse, _form_field_results, _question_earned_points, _question_is_correct, _quiz_question_points, _score_quiz)



router = APIRouter()

@router.get("/publies", dependencies=[Depends(allow_user)])
def list_published_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> list[QuizRead]:
    quizzes = db.scalars(
        select(Quiz).where(Quiz.statut == "PUBLIE").order_by(Quiz.cree_le.desc())
    ).all()
    accessible_quizzes = [
        quiz
        for quiz in quizzes
        if _quiz_has_access(db, quiz, user) and _quiz_currently_available(quiz)
    ]
    attempts_by_quiz: dict[str, list[QuizAttempt]] = {}
    if accessible_quizzes:
        attempts = db.scalars(
            select(QuizAttempt)
            .where(
                QuizAttempt.quiz_id.in_([quiz.id for quiz in accessible_quizzes]),
                QuizAttempt.utilisateur_id == user.id,
            )
            .order_by(QuizAttempt.soumise_le.desc(), QuizAttempt.id.desc())
        ).all()
        for attempt in attempts:
            attempts_by_quiz.setdefault(attempt.quiz_id, []).append(attempt)

    visible: list[QuizRead] = []
    for quiz in accessible_quizzes:
        read = _read_quiz(quiz, reveal_answers=False)
        cycle = cycle_publication_actif(db, quiz)
        cycle_id = cycle.id if cycle is not None else None
        attempts = [
            attempt
            for attempt in attempts_by_quiz.get(quiz.id, [])
            if attempt.cycle_publication_id == cycle_id
        ]
        read.settings["attemptsUsed"] = len(attempts)
        if attempts:
            read.settings["lastAttempt"] = QuizAttemptSubmissionRead.model_validate(
                attempts[0]
            ).model_dump(mode="json", exclude={"note_sur_20"})
        visible.append(read)
    return visible

@router.get("/{quiz_id}", dependencies=[Depends(allow_user)])
def get_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.statut != "PUBLIE":
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_has_access(db, quiz, user):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_currently_available(quiz):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    cycle = cycle_publication_actif(db, quiz)
    cycle_id = cycle.id if cycle is not None else None
    read = _read_quiz(quiz, reveal_answers=False)
    read.settings["attemptsUsed"] = db.scalar(
        select(func.count(QuizAttempt.id)).where(
            QuizAttempt.quiz_id == quiz.id,
            QuizAttempt.utilisateur_id == user.id,
            QuizAttempt.cycle_publication_id == cycle_id,
        )
    ) or 0
    return read

@router.post("/{quiz_id}/tentatives/demarrer", dependencies=[Depends(allow_user)])
def start_quiz_attempt(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> QuizAttemptSessionRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.statut != "PUBLIE":
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_has_access(db, quiz, user):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_currently_available(quiz):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    cycle = cycle_publication_actif(db, quiz)
    if cycle is None:
        raise HTTPException(status_code=409, detail="Aucun cycle de publication actif pour ce QCM.")
    _ensure_attempts_remaining(db, quiz, user)
    if quiz.duree_minutes and quiz.duree_minutes >= 1:
        finaliser_tentatives_quiz_expirees(db)
    if not quiz.duree_minutes or quiz.duree_minutes < 1:
        raise HTTPException(status_code=409, detail="Ce quiz n’a pas de durée limitée.")

    session = db.scalar(
        select(QuizAttemptSession)
        .where(
            QuizAttemptSession.quiz_id == quiz.id,
            QuizAttemptSession.utilisateur_id == user.id,
            QuizAttemptSession.cycle_publication_id == cycle.id,
            QuizAttemptSession.soumise_le.is_(None),
        )
        .order_by(QuizAttemptSession.demarree_le.desc())
    )
    if session is None:
        session = QuizAttemptSession(
            quiz_id=quiz.id,
            utilisateur_id=user.id,
            cycle_publication_id=cycle.id,
            demarree_le=datetime.now(timezone.utc),
        )
        db.add(session)
        db.commit()
        db.refresh(session)
    started_at = session.demarree_le
    started_at = (
        started_at.replace(tzinfo=timezone.utc)
        if started_at.tzinfo is None
        else started_at.astimezone(timezone.utc)
    )
    return QuizAttemptSessionRead(
        session_id=session.id,
        demarree_le=started_at,
        duree_minutes=quiz.duree_minutes,
    )

@router.post("/{quiz_id}/tentatives", dependencies=[Depends(allow_user)])
def submit_quiz_attempt(
    quiz_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> QuizAttemptRead | QuizAttemptSubmissionRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.statut != "PUBLIE":
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_has_access(db, quiz, user):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_currently_available(quiz):
        raise HTTPException(status_code=409, detail="Ce quiz n’est pas disponible à cette date.")
    cycle = cycle_publication_actif(db, quiz)
    if cycle is None:
        raise HTTPException(status_code=409, detail="Aucun cycle de publication actif pour ce QCM.")
    if quiz.duree_minutes:
        finaliser_tentatives_quiz_expirees(db)
    _ensure_attempts_remaining(db, quiz, user)

    answers = payload.get("answers")
    if not isinstance(answers, dict):
        raise HTTPException(status_code=422, detail="Les réponses doivent être transmises sous forme d’objet.")
    skipped_question_ids = payload.get("skippedQuestionIds", [])
    if not isinstance(skipped_question_ids, list) or any(
        not isinstance(question_id, str) for question_id in skipped_question_ids
    ):
        raise HTTPException(status_code=422, detail="Les questions passées doivent être transmises sous forme de liste.")
    attempt_session: QuizAttemptSession | None = None
    if quiz.duree_minutes:
        attempt_session = db.scalar(
            select(QuizAttemptSession)
            .where(
                QuizAttemptSession.quiz_id == quiz.id,
                QuizAttemptSession.utilisateur_id == user.id,
                QuizAttemptSession.cycle_publication_id == cycle.id,
                QuizAttemptSession.soumise_le.is_(None),
            )
            .order_by(QuizAttemptSession.demarree_le.desc())
        )
        if attempt_session is None:
            raise HTTPException(status_code=409, detail="Démarrez une tentative avant de soumettre.")
        started_at = attempt_session.demarree_le
        started_at = (
            started_at.replace(tzinfo=timezone.utc)
            if started_at.tzinfo is None
            else started_at.astimezone(timezone.utc)
        )
        deadline = started_at + timedelta(minutes=quiz.duree_minutes)
        now = datetime.now(timezone.utc)
        if now > deadline + timedelta(seconds=15):
            finaliser_tentatives_quiz_expirees(db, now, grace=timedelta(0))
            raise HTTPException(status_code=409, detail="Le temps imparti est écoulé.")
    question_ids = {question["id"] for question in quiz.questions}
    if any(question_id not in question_ids for question_id in answers):
        raise HTTPException(status_code=422, detail="Une réponse cible une question inconnue.")
    if any(question_id not in question_ids for question_id in skipped_question_ids):
        raise HTTPException(status_code=422, detail="Une question passée est inconnue.")
    if set(answers).intersection(skipped_question_ids):
        raise HTTPException(status_code=422, detail="Une question ne peut pas être répondue et passée.")
    missing_required = []
    for question in quiz.questions:
        question_id = question["id"]
        if not question.get("required") or question_id in skipped_question_ids:
            continue
        answer = answers.get(question_id)
        if question_id not in answers or (
            question.get("type") == "MATRIX"
            and (
                not isinstance(answer, dict)
                or set(answer) != {row["id"] for row in question.get("matrixRows", [])}
            )
        ):
            missing_required.append(question_id)
    if missing_required and not (
        attempt_session is not None
        and datetime.now(timezone.utc) >= deadline
    ):
        raise HTTPException(status_code=422, detail="Répondez à toutes les questions obligatoires.")
    attempt = QuizAttempt(
        quiz_id=quiz.id,
        utilisateur_id=user.id,
        cycle_publication_id=cycle.id,
        reponses=answers,
        note_sur_20=_score_quiz(quiz, answers),
    )
    db.add(attempt)
    if attempt_session is not None:
        attempt_session.soumise_le = datetime.now(timezone.utc)
    db.commit()
    db.refresh(attempt)
    submission = QuizAttemptSubmissionRead.model_validate(attempt)
    for question, possible_points, correct in _quiz_question_points(quiz, answers):
        answer = answers.get(str(question["id"]))
        submission.resultats.append(
            {
                "id": str(question["id"]),
                "reussie": correct,
                "points_obtenus": _question_earned_points(
                    question,
                    answer,
                    possible_points,
                    correct,
                ),
                "points_possibles": possible_points,
                "champs_formulaire": _form_field_results(
                    question,
                    answer,
                    possible_points,
                ),
                "feedback": str(
                    question.get("feedbackCorrect") or ""
                    if correct
                    else _feedback_incorrect_avec_bonne_reponse(question)
                ),
            }
        )
    return submission

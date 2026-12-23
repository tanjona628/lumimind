from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from sqlalchemy import or_, select

from sqlalchemy.orm import Session

from app.core.base import obtenir_session

from app.models.entities import (
    Course,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizAttemptSession,
    QuizPublicationCycle,
    User,
)

from app.routers.courses.cours import require_course_editor

from app.schemas.entities import (
    CourseQuizPendingParticipantsRead,
    CourseQuizTrackingParticipantsRead,
    CourseQuizTrackingRead,
    QuizPublicationCycleTrackingRead,
    QuizTrackingParticipantRead,
    QuizTrackingQuestionFailureRead,
    QuizTrackingQuestionRead,
)

from .dependencies import allow_manager

from app.services.assessments.quiz.scoring import _question_is_correct

from app.services.assessments.quiz.tracking import (_effective_question_tracking, _effective_quiz_grade, _utc_naive_datetime)



router = APIRouter()


def _cycle_for_tracking(
    db: Session,
    quiz: Quiz,
    cycle_id: str | None,
) -> QuizPublicationCycle | None:
    statement = select(QuizPublicationCycle).where(
        QuizPublicationCycle.quiz_id == quiz.id
    )
    if cycle_id:
        statement = statement.where(QuizPublicationCycle.id == cycle_id)
    else:
        statement = statement.order_by(QuizPublicationCycle.numero.desc()).limit(1)
    cycle = db.scalar(statement)
    if cycle_id and cycle is None:
        raise HTTPException(status_code=404, detail="Cycle de publication introuvable.")
    return cycle


@router.get(
    "/cours/{course_id}/suivi",
    response_model=list[CourseQuizTrackingRead],
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_tracking(
    course_id: str,
    db: Session = Depends(obtenir_session),
) -> list[CourseQuizTrackingRead]:
    quizzes = [
        quiz
        for quiz in db.scalars(
            select(Quiz).where(Quiz.cours_id == course_id).order_by(Quiz.titre, Quiz.id)
        ).all()
        if (quiz.settings or {}).get("questionBank") is not True
    ]
    if not quizzes:
        return []

    quiz_ids = [quiz.id for quiz in quizzes]
    latest_cycles = {}
    for cycle in db.scalars(
        select(QuizPublicationCycle)
        .where(QuizPublicationCycle.quiz_id.in_(quiz_ids))
        .order_by(QuizPublicationCycle.numero.desc())
    ).all():
        latest_cycles.setdefault(cycle.quiz_id, cycle)
    course = db.get(Course, course_id)
    course_assignee_ids = (
        {assignment.utilisateur_id for assignment in course.assignations}
        if course is not None
        else set()
    )
    audience_counts: dict[str, int] = {}
    for quiz_id, user_id in db.execute(
        select(QuizAssignment.quiz_id, QuizAssignment.utilisateur_id).where(
            QuizAssignment.quiz_id.in_(quiz_ids)
        )
    ):
        if course_assignee_ids and user_id not in course_assignee_ids:
            continue
        audience_counts[quiz_id] = audience_counts.get(quiz_id, 0) + 1
    attempt_rows = db.scalars(
        select(QuizAttempt)
        .where(QuizAttempt.quiz_id.in_(quiz_ids))
        .order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_quiz_user: dict[str, dict[str, list[QuizAttempt]]] = {}
    for attempt in attempt_rows:
        attempts_by_quiz_user.setdefault(attempt.quiz_id, {}).setdefault(
            attempt.utilisateur_id, []
        ).append(attempt)

    tracking = []
    for quiz in quizzes:
        cycle = latest_cycles.get(quiz.id)
        cycle_settings = cycle.settings if cycle is not None else quiz.settings or {}
        cycle_questions = cycle.questions if cycle is not None else quiz.questions or []
        grading_method = cycle_settings.get("gradingMethod", "HIGHEST")
        quiz_attempts = attempts_by_quiz_user.get(quiz.id, {})
        if cycle is not None:
            quiz_attempts = {
                user_id: [
                    attempt
                    for attempt in attempts
                    if attempt.cycle_publication_id == cycle.id
                ]
                for user_id, attempts in quiz_attempts.items()
            }
        learner_grades = [
            _effective_quiz_grade(attempts, grading_method)[0]
            for attempts in quiz_attempts.values()
            if attempts
        ]
        learner_count = len(learner_grades)
        audience_count = (
            len(cycle.assignations)
            if cycle is not None
            else audience_counts.get(quiz.id, 0)
        )
        tracking.append(
            CourseQuizTrackingRead(
                quiz_id=quiz.id,
                titre=cycle.titre if cycle is not None else quiz.titre,
                nombre_questions=len(cycle_questions),
                nombre_apprenants=audience_count,
                participation=learner_count,
                en_attente=max(0, audience_count - learner_count),
                note_min=round(min(learner_grades), 2) if learner_count else None,
                note_max=round(max(learner_grades), 2) if learner_count else None,
                note_moyenne=round(sum(learner_grades) / learner_count, 2)
                if learner_count
                else None,
                cycle_publication_id=cycle.id if cycle is not None else None,
                numero_cycle=cycle.numero if cycle is not None else None,
                cycle_publie_le=cycle.publie_le if cycle is not None else None,
                cycle_depublie_le=cycle.depublie_le if cycle is not None else None,
            )
        )
    return tracking


@router.get(
    "/cours/{course_id}/quiz/{quiz_id}/cycles",
    response_model=list[QuizPublicationCycleTrackingRead],
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_publication_cycles(
    course_id: str,
    quiz_id: str,
    db: Session = Depends(obtenir_session),
) -> list[QuizPublicationCycleTrackingRead]:
    quiz = db.get(Quiz, quiz_id)
    if (
        quiz is None
        or quiz.cours_id != course_id
        or (quiz.settings or {}).get("questionBank") is True
    ):
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    cycles = db.scalars(
        select(QuizPublicationCycle)
        .where(QuizPublicationCycle.quiz_id == quiz_id)
        .order_by(QuizPublicationCycle.numero.desc())
    ).all()
    attempts = db.scalars(
        select(QuizAttempt)
        .where(QuizAttempt.quiz_id == quiz_id)
        .order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_cycle_user: dict[str, dict[str, list[QuizAttempt]]] = {}
    for attempt in attempts:
        if attempt.cycle_publication_id:
            attempts_by_cycle_user.setdefault(
                attempt.cycle_publication_id, {}
            ).setdefault(attempt.utilisateur_id, []).append(attempt)

    result = []
    for cycle in cycles:
        cycle_settings = cycle.settings or {}
        grading_method = cycle_settings.get("gradingMethod", "HIGHEST")
        grades = [
            _effective_quiz_grade(user_attempts, grading_method)[0]
            for user_attempts in attempts_by_cycle_user.get(cycle.id, {}).values()
        ]
        participants = len(grades)
        audience = len(cycle.assignations)
        score_settings = {
            key: cycle_settings[key]
            for key in ("maxScore", "passingScore", "passingGrade")
            if key in cycle_settings
        }
        result.append(
            QuizPublicationCycleTrackingRead(
                id=cycle.id,
                numero=cycle.numero,
                titre=cycle.titre,
                nombre_questions=len(cycle.questions or []),
                publie_le=cycle.publie_le,
                depublie_le=cycle.depublie_le,
                historique_incomplet=cycle.historique_incomplet,
                nombre_apprenants=audience,
                participation=participants,
                en_attente=max(0, audience - participants),
                note_min=round(min(grades), 2) if grades else None,
                note_max=round(max(grades), 2) if grades else None,
                note_moyenne=round(sum(grades) / participants, 2)
                if participants
                else None,
                settings=score_settings,
            )
        )
    return result

@router.get(
    "/cours/{course_id}/quiz/{quiz_id}/questions",
    response_model=list[QuizTrackingQuestionFailureRead],
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_question_failures(
    course_id: str,
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    cycle_id: str | None = Query(default=None),
) -> list[QuizTrackingQuestionFailureRead]:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    cycle = _cycle_for_tracking(db, quiz, cycle_id)
    attempt_query = (
        select(QuizAttempt, User)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
    )
    if cycle is not None:
        attempt_query = attempt_query.where(
            QuizAttempt.cycle_publication_id == cycle.id
        )
    attempt_rows = db.execute(
        attempt_query.order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_user: dict[str, tuple[User, list[QuizAttempt]]] = {}
    for attempt, user in attempt_rows:
        attempts_by_user.setdefault(user.id, (user, []))[1].append(attempt)
    assignments = (
        cycle.assignations
        if cycle is not None
        else db.scalars(
            select(QuizAssignment).where(QuizAssignment.quiz_id == quiz_id)
        ).all()
    )
    assignment_by_user = {assignment.utilisateur_id: assignment for assignment in assignments}

    tracking_quiz = cycle or quiz
    grading_method = (tracking_quiz.settings or {}).get("gradingMethod", "HIGHEST")
    failures_by_question = {
        str(question["id"]): 0 for question in tracking_quiz.questions or []
    }
    failed_participants_by_question: dict[str, list[dict[str, str]]] = {
        question_id: [] for question_id in failures_by_question
    }
    for user, user_attempts in attempts_by_user.values():
        if grading_method == "AVERAGE":
            effective_attempts = user_attempts
        else:
            effective_attempts = [_effective_quiz_grade(user_attempts, grading_method)[1]]
        for question in tracking_quiz.questions or []:
            question_id = str(question["id"])
            if any(
                not _question_is_correct(
                    question,
                    attempt.reponses.get(question_id),
                )
                for attempt in effective_attempts
            ):
                failures_by_question[question_id] += 1
                assignment = assignment_by_user.get(user.id)
                nom_complet = " ".join(
                    part for part in (user.prenom, user.nom) if part
                ).strip()
                failed_participants_by_question[question_id].append(
                    {
                        "matricule": user.matricule
                        or (assignment.matricule if assignment else None)
                        or "",
                        "nom_complet": nom_complet or user.nom,
                    }
                )

    participant_count = len(attempts_by_user)
    return [
        QuizTrackingQuestionFailureRead(
            id=str(question["id"]),
            enonce=str(question.get("title") or question.get("enonce") or question.get("question") or ""),
            echecs=failures_by_question[str(question["id"])],
            total_participants=participant_count,
            taux_echec=round(
                failures_by_question[str(question["id"])] * 100 / participant_count,
                1,
            )
            if participant_count
            else 0.0,
            apprenants_en_echec=failed_participants_by_question[str(question["id"])],
        )
        for question in tracking_quiz.questions or []
    ]

@router.get(
    "/cours/{course_id}/quiz/{quiz_id}/participants",
    response_model=CourseQuizTrackingParticipantsRead,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_tracking_participants(
    course_id: str,
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    cycle_id: str | None = Query(default=None),
) -> CourseQuizTrackingParticipantsRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    cycle = _cycle_for_tracking(db, quiz, cycle_id)
    attempt_query = (
        select(QuizAttempt, User)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
    )
    if cycle is not None:
        attempt_query = attempt_query.where(
            QuizAttempt.cycle_publication_id == cycle.id
        )
    attempt_rows = db.execute(
        attempt_query.order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_user: dict[str, tuple[User, list[QuizAttempt]]] = {}
    for attempt, user in attempt_rows:
        attempts_by_user.setdefault(user.id, (user, []))[1].append(attempt)

    assignments = (
        cycle.assignations
        if cycle is not None
        else db.scalars(
            select(QuizAssignment).where(QuizAssignment.quiz_id == quiz_id)
        ).all()
    )
    assignment_by_user = {assignment.utilisateur_id: assignment for assignment in assignments}
    sessions_by_user: dict[str, list[QuizAttemptSession]] = {}
    session_query = select(QuizAttemptSession).where(
        QuizAttemptSession.quiz_id == quiz_id,
        QuizAttemptSession.soumise_le.is_not(None),
    )
    if cycle is not None:
        session_query = session_query.where(
            QuizAttemptSession.cycle_publication_id == cycle.id
        )
    for attempt_session in db.scalars(
        session_query.order_by(QuizAttemptSession.demarree_le)
    ).all():
        sessions_by_user.setdefault(attempt_session.utilisateur_id, []).append(
            attempt_session
        )
    tracking_quiz = cycle or quiz
    grading_method = (tracking_quiz.settings or {}).get("gradingMethod", "HIGHEST")
    participants = []
    for user, attempts in attempts_by_user.values():
        grade, selected_attempt = _effective_quiz_grade(attempts, grading_method)
        learner_sessions = sessions_by_user.get(user.id, [])
        attempt_session = (
            min(
                learner_sessions,
                key=lambda item: abs(
                    (
                        _utc_naive_datetime(item.soumise_le)
                        - _utc_naive_datetime(selected_attempt.soumise_le)
                    ).total_seconds()
                ),
            )
            if learner_sessions
            else None
        )
        started_at = attempt_session.demarree_le if attempt_session else None
        submitted_at = selected_attempt.soumise_le
        elapsed_seconds = (
            max(
                0,
                int(
                    (
                        _utc_naive_datetime(attempt_session.soumise_le)
                        - _utc_naive_datetime(started_at)
                    ).total_seconds()
                ),
            )
            if attempt_session and attempt_session.soumise_le and started_at
            else None
        )
        assignment = assignment_by_user.get(user.id)
        nom_complet = " ".join(part for part in (user.prenom, user.nom) if part).strip()
        participants.append(
            QuizTrackingParticipantRead(
                matricule=user.matricule or (assignment.matricule if assignment else None) or "",
                nom_complet=nom_complet or user.nom,
                note_sur_20=grade,
                demarree_le=started_at,
                soumise_le=submitted_at,
                temps_utilise_secondes=elapsed_seconds,
                questions=[
                    QuizTrackingQuestionRead.model_validate(question)
                    for question in _effective_question_tracking(
                        tracking_quiz,
                        attempts,
                        grading_method,
                    )
                ],
            )
        )
    participants.sort(
        key=lambda participant: (
            participant.nom_complet.casefold(),
            participant.matricule,
        )
    )
    return CourseQuizTrackingParticipantsRead(participants=participants)

@router.get(
    "/cours/{course_id}/quiz/{quiz_id}/pending",
    response_model=CourseQuizPendingParticipantsRead,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_pending_participants(
    course_id: str,
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    cycle_id: str | None = Query(default=None),
) -> CourseQuizPendingParticipantsRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    cycle = _cycle_for_tracking(db, quiz, cycle_id)
    course = db.get(Course, course_id)
    course_assignee_ids = (
        {assignment.utilisateur_id for assignment in course.assignations}
        if course is not None
        else set()
    )
    assignments = (
        sorted(cycle.assignations, key=lambda assignment: (assignment.nom, assignment.matricule or ""))
        if cycle is not None
        else db.scalars(
            select(QuizAssignment)
            .where(QuizAssignment.quiz_id == quiz_id)
            .order_by(QuizAssignment.nom, QuizAssignment.matricule)
        ).all()
    )
    attempt_query = (
        select(QuizAttempt.utilisateur_id, User.matricule)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
    )
    if cycle is not None:
        attempt_query = attempt_query.where(
            QuizAttempt.cycle_publication_id == cycle.id
        )
    attempt_rows = db.execute(
        attempt_query
    ).all()
    attempted_user_ids = {user_id for user_id, _ in attempt_rows}
    attempted_matricules = {
        matricule for _, matricule in attempt_rows if matricule
    }
    pending_assignments = [
        assignment
        for assignment in assignments
        if assignment.utilisateur_id not in attempted_user_ids
        and (not assignment.matricule or assignment.matricule not in attempted_matricules)
        and (
            cycle is not None
            or not course_assignee_ids
            or assignment.utilisateur_id in course_assignee_ids
        )
    ]
    user_predicates = []
    assignment_user_ids = [
        assignment.utilisateur_id for assignment in pending_assignments
    ]
    assignment_matricules = [
        assignment.matricule
        for assignment in pending_assignments
        if assignment.matricule
    ]
    if assignment_user_ids:
        user_predicates.append(User.id.in_(assignment_user_ids))
    if assignment_matricules:
        user_predicates.append(User.matricule.in_(assignment_matricules))
    users = (
        db.scalars(select(User).where(or_(*user_predicates))).all()
        if user_predicates
        else []
    )
    users_by_id = {user.id: user for user in users}
    users_by_matricule = {
        user.matricule: user for user in users if user.matricule
    }

    pending_participants = []
    for assignment in pending_assignments:
        user = users_by_id.get(assignment.utilisateur_id) or users_by_matricule.get(
            assignment.matricule or ""
        )
        nom_complet = (
            " ".join(part for part in (user.prenom, user.nom) if part).strip()
            if user is not None
            else ""
        )
        pending_participants.append(
            {
                "matricule": (user.matricule if user is not None else None)
                or assignment.matricule
                or "",
                "nom_complet": nom_complet or assignment.nom,
            }
        )

    return CourseQuizPendingParticipantsRead(participants=pending_participants)

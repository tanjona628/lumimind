from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import RoleChecker, decode_access_token, get_roles
from app.config import settings
from app.models.entities import Course, CourseModule, Quiz, QuizAssignment, QuizAttempt, User
from app.routers.courses.dependencies import current_user
from app.schemas.entities import (
    AssessmentDraftCreate,
    AssessmentDraftUpdate,
    AssessmentQuestion,
    QuizCreate,
    QuizGenerationDraft,
    QuizGenerationRequest,
    QuizRead,
    QuizPublicationScheduleUpdate,
    QuizAttemptRead,
)
from app.services.assessments.quiz_generation_context import build_module_quiz_context
from app.services.assessments.quiz_generation import generate_quiz_draft
from app.services.assessments.quiz_publication_service import (
    publish_quiz_now,
    update_quiz_schedule,
)
from app.services.courses.course_publication_service import learner_has_course_access
from app.services.integrations.gpao_groups import (
    GpaoGroupsConfigurationError,
    list_all_assignable_users,
    list_group_users,
)
from sqlalchemy.exc import SQLAlchemyError

router = APIRouter(prefix="/api/quizzes", tags=["Quiz"])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_user = RoleChecker(["apprenant", "manager", "admin", "superadmin"])
allow_assessment_reader = RoleChecker(["manager", "admin", "superadmin"])
TYPE_LEGACY = {
    "SINGLE_CHOICE": "QCM",
    "MULTIPLE_CHOICE": "QCM",
    "TRUE_FALSE": "VRAI_FAUX",
    "FILL_IN_THE_BLANK": "REPONSE_COURTE",
    "SHORT_TEXT": "REPONSE_COURTE",
}
QUESTION_TYPES = {
    "SINGLE_CHOICE",
    "MULTIPLE_CHOICE",
    "TRUE_FALSE",
    "FILL_IN_THE_BLANK",
    "SHORT_TEXT",
    "LONG_TEXT",
    "NUMERIC",
    "RATING",
    "NPS",
    "DATE",
    "DROPDOWN",
    "RANKING",
    "MATRIX",
}


def _user_id(payload: dict[str, Any], db: Session) -> str:
    subject = str(payload.get("sub") or "")
    user = db.scalar(select(User).where(User.keycloak_subject == subject))
    if user is None:
        user = db.get(User, subject)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="L’utilisateur doit être provisionné avant de créer un quiz.",
        )
    return user.id


def _date_setting(value: Any, label: str) -> None:
    if value in (None, ""):
        return
    try:
        datetime.fromisoformat(str(value))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=f"Date invalide : {label}.") from error


def _validate_quiz_settings(settings: dict[str, Any], questions: list[dict[str, Any]]) -> None:
    if not str(settings.get("title", "")).strip():
        raise HTTPException(status_code=422, detail="Le titre du quiz est obligatoire.")
    attempts = settings.get("attemptsAllowed", 1)
    if isinstance(attempts, bool) or not isinstance(attempts, int) or attempts < 1 or attempts > 100:
        raise HTTPException(status_code=422, detail="Le nombre de tentatives doit être entre 1 et 100.")
    passing_grade = settings.get("passingGrade", 50)
    if isinstance(passing_grade, bool) or not isinstance(passing_grade, (int, float)) or not 0 <= passing_grade <= 100:
        raise HTTPException(status_code=422, detail="La note minimale doit être comprise entre 0 et 100.")
    if settings.get("gradingMethod", "HIGHEST") not in {"HIGHEST", "AVERAGE", "FIRST", "LAST"}:
        raise HTTPException(status_code=422, detail="La méthode de notation est invalide.")
    if settings.get("scoreMode", "CUSTOM") not in {"CUSTOM", "RANDOM"}:
        raise HTTPException(status_code=422, detail="Le mode de répartition des points est invalide.")
    for setting_name in ("assignedUserIds", "assignedGroupIds", "excludedUserIds"):
        values = settings.get(setting_name, [])
        if not isinstance(values, list) or any(not isinstance(value, str) or not value.strip() for value in values):
            raise HTTPException(status_code=422, detail="La liste des destinataires du quiz est invalide.")
    if not isinstance(settings.get("allUsers", False), bool):
        raise HTTPException(status_code=422, detail="L’option de destinataires du quiz est invalide.")
    if any(
        not isinstance(settings.get(name, default), bool)
        for name, default in (
            ("shuffleQuestions", False),
            ("shuffleAnswers", True),
            ("oneQuestionPerPage", False),
            ("showFeedback", True),
        )
    ):
        raise HTTPException(status_code=422, detail="Un paramètre de comportement du quiz est invalide.")
    duration = settings.get("durationMinutes")
    if duration is not None and (
        isinstance(duration, bool) or not isinstance(duration, int) or duration < 1
    ):
        raise HTTPException(status_code=422, detail="La durée doit être un nombre de minutes positif ou vide.")
    _validate_availability(settings)
    question_ids = [question["id"] for question in questions]
    if len(question_ids) != len(set(question_ids)):
        raise HTTPException(status_code=422, detail="Chaque question doit avoir un identifiant unique.")
    for index, question in enumerate(questions, start=1):
        question_type = question["type"]
        options = question["options"]
        option_ids = [option["id"] for option in options]
        if len(option_ids) != len(set(option_ids)):
            raise HTTPException(
                status_code=422,
                detail=f"Les choix de la question {index} doivent avoir des identifiants uniques.",
            )
        if question_type not in QUESTION_TYPES or not question["title"].strip():
            raise HTTPException(
                status_code=422,
                detail=f"Le type et l’énoncé de la question {index} sont obligatoires et valides.",
            )
        if question_type in {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "DROPDOWN"}:
            if len(options) < 2 or any(not option["label"].strip() for option in options):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir au moins deux choix renseignés.",
                )
        if question_type in {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "DROPDOWN"}:
            correct_ids = set(question["correctOptionIds"])
            option_ids = {option["id"] for option in options}
            if not correct_ids or not correct_ids.issubset(option_ids):
                raise HTTPException(
                    status_code=422,
                    detail=f"Indiquez une réponse correcte valide pour la question {index}.",
                )
            if question_type in {"SINGLE_CHOICE", "TRUE_FALSE", "DROPDOWN"} and len(correct_ids) != 1:
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir exactement une réponse correcte.",
                )
        if question_type == "MATRIX":
            rows = question["matrixRows"]
            columns = question["matrixColumns"]
            row_ids = [item["id"] for item in rows]
            column_ids = [item["id"] for item in columns]
            correct_matrix = question["correctMatrix"]
            if (
                len(rows) < 2
                or len(columns) < 2
                or any(not item["label"].strip() for item in rows + columns)
                or len(row_ids) != len(set(row_ids))
                or len(column_ids) != len(set(column_ids))
                or set(correct_matrix) != set(row_ids)
                or not set(correct_matrix.values()).issubset(set(column_ids))
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La matrice de la question {index} doit avoir des réponses correctes pour chaque ligne.",
                )
        if question_type == "RANKING" and (
            len(options) < 2 or any(not option["label"].strip() for option in options)
        ):
            raise HTTPException(
                status_code=422,
                detail=f"La question de classement {index} doit avoir au moins deux éléments renseignés.",
            )
        if question_type in {"RATING", "NPS", "NUMERIC"}:
            minimum, maximum = question.get("minimum"), question.get("maximum")
            if minimum is None or maximum is None or minimum >= maximum:
                raise HTTPException(
                    status_code=422,
                    detail=f"Définissez une échelle valide (minimum et maximum) pour la question {index}.",
                )
            if question_type == "NPS" and (minimum != 0 or maximum != 10):
                raise HTTPException(status_code=422, detail="Une échelle NPS doit aller de 0 à 10.")
        if question_type in {
            "SHORT_TEXT",
            "LONG_TEXT",
            "NUMERIC",
            "RATING",
            "NPS",
            "DATE",
            "FILL_IN_THE_BLANK",
        } and not question.get("correctAnswer", "").strip():
            raise HTTPException(
                status_code=422,
                detail=f"Renseignez la réponse attendue pour la question {index}.",
            )
        if question.get("showIfQuestionId"):
            preceding_ids = {item["id"] for item in questions[: index - 1]}
            if (
                question["showIfQuestionId"] not in preceding_ids
                or not question.get("showIfValue", "").strip()
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La règle conditionnelle de la question {index} est invalide.",
                )


def _validate_availability(settings: dict[str, Any]) -> None:
    start = settings.get("availableFrom")
    end = settings.get("availableUntil")
    _date_setting(start, "disponible à partir du")
    _date_setting(end, "disponible jusqu’au")
    if start and end:
        start_date = datetime.fromisoformat(str(start))
        end_date = datetime.fromisoformat(str(end))
        if start_date.tzinfo is None and end_date.tzinfo is not None:
            start_date = start_date.replace(tzinfo=end_date.tzinfo)
        elif end_date.tzinfo is None and start_date.tzinfo is not None:
            end_date = end_date.replace(tzinfo=start_date.tzinfo)
        if start_date >= end_date:
            raise HTTPException(status_code=422, detail="La date de fin doit être postérieure à la date de début.")


def _normalize_legacy_question(question: dict[str, Any], index: int) -> dict[str, Any]:
    question_type = str(question.get("type_question", "QCM"))
    canonical_type = {
        "QCM": "SINGLE_CHOICE",
        "VRAI_FAUX": "TRUE_FALSE",
        "REPONSE_COURTE": "SHORT_TEXT",
    }.get(question_type, question_type)
    options = [
        {"id": f"legacy-{index}-{option_index}", "label": str(label), "score": None}
        for option_index, label in enumerate(question.get("propositions", []))
    ]
    correct = question.get("reponse_correcte")
    correct_values = correct if isinstance(correct, list) else [correct]
    return {
        **question,
        "id": str(question.get("id") or f"legacy-question-{index}"),
        "type": canonical_type,
        "title": str(question.get("title") or question.get("enonce") or ""),
        "description": str(question.get("description") or ""),
        "required": True,
        "points": question.get("points", 1),
        "options": question.get("options") or options,
        "correctOptionIds": question.get("correctOptionIds")
        or [option["id"] for option in options if option["label"] in correct_values],
        "correctAnswer": question.get("correctAnswer") or (str(correct) if correct else ""),
        "feedbackCorrect": question.get("feedbackCorrect", ""),
        "feedbackIncorrect": question.get("feedbackIncorrect", ""),
        "showIfQuestionId": question.get("showIfQuestionId", ""),
        "showIfValue": question.get("showIfValue", ""),
    }


def _public_questions(questions: list[dict[str, Any]], reveal_answers: bool) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for question in questions:
        item = dict(question)
        item.setdefault("enonce", item.get("title", ""))
        item.setdefault("title", item.get("enonce", ""))
        item.setdefault("type_question", TYPE_LEGACY.get(item.get("type", ""), item.get("type", "")))
        item.setdefault(
            "propositions",
            [option.get("label", "") for option in item.get("options", [])],
        )
        if not reveal_answers:
            for key in (
                "correctOptionIds",
                "correctMatrix",
                "correctAnswer",
                "feedbackCorrect",
                "feedbackIncorrect",
                "reponse_correcte",
            ):
                item.pop(key, None)
            if "options" in item:
                item["options"] = [
                    {key: value for key, value in option.items() if key != "score"}
                    for option in item["options"]
                ]
        return_item = item
        result.append(return_item)
    return result


def _read_quiz(quiz: Quiz, reveal_answers: bool) -> QuizRead:
    settings = dict(quiz.settings or {})
    settings.pop("documentId", None)
    if reveal_answers:
        settings["assignedUserIds"] = [
            assignment.matricule or assignment.utilisateur_id
            for assignment in quiz.assignations
        ]
    else:
        for key in (
            "assignedUserIds",
            "assignedGroupIds",
            "excludedUserIds",
            "allUsers",
            "questionPoints",
        ):
            settings.pop(key, None)
    return QuizRead.model_validate(
        {
            "id": quiz.id,
            "titre": quiz.titre,
            "description": quiz.description,
            "cours_id": quiz.cours_id,
            "module_id": quiz.module_id,
            "lecon_id": quiz.lecon_id,
            "questions": _public_questions(quiz.questions, reveal_answers),
            "niveau": quiz.niveau,
            "langue": quiz.langue,
            "duree_minutes": quiz.duree_minutes,
            "settings": settings,
            "statut": quiz.statut,
            "date_publication_prevue": quiz.date_publication_prevue,
            "publie_le": quiz.publie_le,
            "cree_par": quiz.cree_par,
            "cree_le": quiz.cree_le,
        }
    )


def _resolve_quiz_assignments(
    settings: dict[str, Any],
    gpao: Session | None,
    reference: Session | None,
) -> list[dict[str, str | None]]:
    group_ids = list(dict.fromkeys(settings.get("assignedGroupIds", [])))
    user_ids = list(dict.fromkeys(settings.get("assignedUserIds", [])))
    excluded_ids = set(settings.get("excludedUserIds", []))
    if not group_ids and not user_ids and not settings.get("allUsers"):
        return []
    if gpao is None:
        raise HTTPException(status_code=503, detail="La base GPAO n’est pas configurée.")
    if group_ids and reference is None:
        raise HTTPException(status_code=503, detail="La base de référence n’est pas configurée.")

    try:
        available = {
            str(user["matricule"]): user
            for user in list_all_assignable_users(gpao)
            if user.get("matricule")
        }
        selected = dict(available) if settings.get("allUsers") else {}
        for user_id in user_ids:
            if user_id not in available:
                raise HTTPException(
                    status_code=422,
                    detail="Un utilisateur assigné au quiz est introuvable dans la base GPAO.",
                )
            selected[user_id] = available[user_id]

        for group_id in group_ids:
            skip = 0
            while True:
                group_users = list_group_users(reference, gpao, group_id, "", skip, 100)
                selected.update(
                    (str(user["matricule"]), user)
                    for user in group_users
                    if user.get("matricule")
                )
                if len(group_users) < 100:
                    break
                skip += len(group_users)

        return [
            user for user_id, user in selected.items()
            if user_id not in excluded_ids
        ]
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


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
    start = (quiz.settings or {}).get("availableFrom")
    end = (quiz.settings or {}).get("availableUntil")
    for value, comparison in ((start, "start"), (end, "end")):
        if not value:
            continue
        date = datetime.fromisoformat(str(value))
        date = date.replace(tzinfo=timezone.utc) if date.tzinfo is None else date.astimezone(timezone.utc)
        if comparison == "start" and now < date:
            return False
        if comparison == "end" and now > date:
            return False
    return True


def _score_quiz(quiz: Quiz, answers: dict[str, Any]) -> float:
    settings = quiz.settings or {}
    random_points = settings.get("questionPoints", {})
    weighted_points: list[tuple[float, bool]] = []
    for question in quiz.questions:
        question_id = question["id"]
        question_type = question.get("type")
        expected = question.get("correctOptionIds", [])
        actual = answers.get(question_id)
        correct = False
        if question_type in {"SINGLE_CHOICE", "TRUE_FALSE", "DROPDOWN"}:
            correct = isinstance(actual, str) and actual in expected
        elif question_type == "MULTIPLE_CHOICE":
            correct = (
                isinstance(actual, list)
                and all(isinstance(value, str) for value in actual)
                and set(actual) == set(expected)
            )
        elif question_type in {"SHORT_TEXT", "LONG_TEXT", "FILL_IN_THE_BLANK", "DATE"}:
            correct = (
                isinstance(actual, str)
                and actual.strip().casefold() == str(question.get("correctAnswer", "")).strip().casefold()
            )
        elif question_type in {"NUMERIC", "RATING", "NPS"}:
            try:
                correct = Decimal(str(actual)) == Decimal(str(question.get("correctAnswer", "")))
            except (InvalidOperation, TypeError, ValueError):
                correct = False
        elif question_type == "RANKING":
            correct = isinstance(actual, list) and actual in (
                [option["id"] for option in question.get("options", [])],
                [option["label"] for option in question.get("options", [])],
            )
        elif question_type == "MATRIX":
            expected_matrix = question.get("correctMatrix", {})
            correct = (
                isinstance(actual, dict)
                and bool(expected_matrix)
                and actual == expected_matrix
            )

        points = (
            float(random_points.get(question_id, 0))
            if settings.get("scoreMode") == "RANDOM"
            else float(question.get("points", 0))
        )
        weighted_points.append((max(points, 0.0), correct))

    total_points = sum(points for points, _ in weighted_points)
    if total_points <= 0 and weighted_points:
        total_points = float(len(weighted_points))
        weighted_points = [(1.0, correct) for _, correct in weighted_points]
    earned = sum(points for points, correct in weighted_points if correct)
    return round(20 * earned / total_points, 2) if total_points else 0.0


def _canonical_request(
    payload: dict[str, Any],
    *,
    allow_empty_questions: bool = False,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if payload.get("schemaVersion"):
        try:
            schema = AssessmentDraftUpdate if allow_empty_questions else AssessmentDraftCreate
            draft = schema.model_validate(payload)
        except ValidationError as error:
            raise HTTPException(
                status_code=422,
                detail=error.errors(include_context=False),
            ) from error
        if draft.kind != "QUIZ":
            raise HTTPException(status_code=422, detail="Le type de contenu doit être QUIZ.")
        settings = dict(draft.settings)
        settings.pop("documentId", None)
        questions = [question.model_dump() for question in draft.questions]
        _validate_quiz_settings(settings, questions)
        return settings, questions

    try:
        legacy = QuizCreate.model_validate(payload)
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors(include_context=False)) from error
    settings = dict(legacy.settings)
    settings.setdefault("title", legacy.titre)
    settings.setdefault("description", legacy.description or "")
    settings.pop("documentId", None)
    settings.setdefault("courseId", legacy.cours_id or "")
    settings.setdefault("moduleId", legacy.module_id or "")
    settings.setdefault("language", legacy.langue)
    settings.setdefault("difficulty", legacy.niveau)
    settings.setdefault("durationMinutes", legacy.duree_minutes)
    try:
        questions = [
            AssessmentQuestion.model_validate(_normalize_legacy_question(question, index)).model_dump()
            for index, question in enumerate(legacy.questions, 1)
        ]
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors(include_context=False)) from error
    _validate_quiz_settings(settings, questions)
    return settings, questions


def _create_quiz(settings: dict[str, Any], questions: list[dict[str, Any]], creator: str) -> Quiz:
    return Quiz(
        titre=str(settings["title"]).strip(),
        description=str(settings.get("description") or ""),
        document_id=None,
        cours_id=settings.get("courseId") or None,
        module_id=settings.get("moduleId") or None,
        niveau=str(settings.get("difficulty") or "INTERMEDIAIRE"),
        langue=str(settings.get("language") or "fr"),
        duree_minutes=settings.get("durationMinutes"),
        settings=settings,
        questions=questions,
        cree_par=creator,
        statut="BROUILLON",
    )


def _validate_module(db: Session, course_id: str | None, module_id: str | None) -> None:
    if not module_id:
        return
    module = db.get(CourseModule, module_id)
    if module is None or module.cours_id != course_id:
        raise HTTPException(status_code=422, detail="Le module sélectionné n'appartient pas à ce cours.")


@router.get("", dependencies=[Depends(allow_assessment_reader)])
def list_quizzes(db: Session = Depends(obtenir_session)) -> list[QuizRead]:
    return [
        _read_quiz(quiz, reveal_answers=True)
        for quiz in db.scalars(select(Quiz).order_by(Quiz.cree_le.desc())).all()
    ]


@router.get("/mes", dependencies=[Depends(allow_manager)])
def list_my_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> list[QuizRead]:
    quizzes = db.scalars(
        select(Quiz).where(Quiz.cree_par == user.id).order_by(Quiz.cree_le.desc())
    ).all()
    return [_read_quiz(quiz, reveal_answers=True) for quiz in quizzes]


@router.get("/generation-config", dependencies=[Depends(allow_manager)])
def quiz_generation_config() -> dict[str, str]:
    return {"provider": "Groq", "model": settings.groq_model}


@router.get("/publies", dependencies=[Depends(allow_user)])
def list_published_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[QuizRead]:
    manager = bool({"manager", "admin", "superadmin"} & set(roles))
    quizzes = db.scalars(
        select(Quiz).where(Quiz.statut == "PUBLIE").order_by(Quiz.cree_le.desc())
    ).all()
    accessible_quizzes = [
        quiz for quiz in quizzes if manager or _quiz_has_access(db, quiz, user)
    ]
    attempts_by_quiz: dict[str, list[QuizAttempt]] = {}
    if not manager and accessible_quizzes:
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
        read = _read_quiz(quiz, reveal_answers=manager)
        if not manager:
            attempts = attempts_by_quiz.get(quiz.id, [])
            read.settings["attemptsUsed"] = len(attempts)
            if attempts:
                read.settings["lastAttempt"] = QuizAttemptRead.model_validate(
                    attempts[0]
                ).model_dump(mode="json")
        visible.append(read)
    return visible


@router.get("/{quiz_id}", dependencies=[Depends(allow_user)])
def get_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    manager = bool({"manager", "admin", "superadmin"} & set(roles))
    if not manager and quiz.statut != "PUBLIE":
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not manager and not _quiz_has_access(db, quiz, user):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    read = _read_quiz(quiz, reveal_answers=manager)
    if not manager:
        read.settings["attemptsUsed"] = db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.quiz_id == quiz.id,
                QuizAttempt.utilisateur_id == user.id,
            )
        ) or 0
    return read


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_quiz(
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    settings, questions = _canonical_request(payload)
    course_id = settings.get("courseId")
    if course_id and db.get(Course, course_id) is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    _validate_module(db, course_id, settings.get("moduleId"))
    quiz = _create_quiz(settings, questions, _user_id(token, db))
    quiz.assignations = [
        QuizAssignment(
            utilisateur_id=str(assignee["id"]),
            matricule=assignee.get("matricule"),
            nom=str(assignee.get("nom") or ""),
        )
        for assignee in _resolve_quiz_assignments(settings, gpao, reference)
    ]
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)


@router.put("/{quiz_id}", dependencies=[Depends(allow_manager)])
def update_quiz(
    quiz_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être modifiés.")
    settings, questions = _canonical_request(payload, allow_empty_questions=True)
    course_id = settings.get("courseId")
    if course_id and db.get(Course, course_id) is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    _validate_module(db, course_id, settings.get("moduleId"))
    assignees = _resolve_quiz_assignments(settings, gpao, reference)
    quiz.titre = str(settings["title"]).strip()
    quiz.description = str(settings.get("description") or "")
    # GED IDs are not SQL document IDs; keep the source in settings, as on creation.
    quiz.document_id = None
    quiz.cours_id = settings.get("courseId") or None
    quiz.module_id = settings.get("moduleId") or None
    quiz.niveau = str(settings.get("difficulty") or "INTERMEDIAIRE")
    quiz.langue = str(settings.get("language") or "fr")
    quiz.duree_minutes = settings.get("durationMinutes")
    quiz.settings = settings
    quiz.questions = questions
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
    return _read_quiz(quiz, reveal_answers=True)


@router.delete("/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(allow_manager)])
def delete_quiz(quiz_id: str, db: Session = Depends(obtenir_session)) -> None:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être supprimés.")
    db.delete(quiz)
    db.commit()


@router.post("/{quiz_id}/publier", dependencies=[Depends(allow_manager)])
def publish_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.cree_par != user.id and not {"admin", "superadmin"} & set(roles):
        raise HTTPException(status_code=403, detail="Vous ne pouvez pas publier ce quiz.")
    try:
        quiz = publish_quiz_now(db, quiz_id)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)


@router.put("/{quiz_id}/planification", dependencies=[Depends(allow_manager)])
def update_quiz_publication_schedule(
    quiz_id: str,
    schedule: QuizPublicationScheduleUpdate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    audience = {
        "assignedUserIds": schedule.assignedUserIds,
        "assignedGroupIds": schedule.assignedGroupIds,
        "allUsers": schedule.allUsers,
        "excludedUserIds": schedule.excludedUserIds,
    }
    assignees = _resolve_quiz_assignments(audience, gpao, reference)
    if schedule.date_publication_prevue is not None and not assignees:
        raise HTTPException(
            status_code=422,
            detail="Assignez au moins un destinataire avant la publication.",
        )
    try:
        quiz = update_quiz_schedule(db, quiz_id, user.id, schedule, assignees)
    except ValueError as error:
        if db.get(Quiz, quiz_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)


@router.post("/{quiz_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
def submit_quiz_for_validation(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.cree_par != user.id:
        raise HTTPException(status_code=403, detail="Seul le créateur du quiz peut le soumettre.")
    if quiz.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être soumis à validation.")
    if not quiz.questions:
        raise HTTPException(status_code=400, detail="Un quiz doit contenir au moins une question.")
    quiz.statut = "SOUMIS_N1"
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)


@router.post("/{quiz_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
def validate_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce quiz n’est pas en attente de validation.")
    if not quiz.questions:
        raise HTTPException(status_code=400, detail="Un quiz doit contenir au moins une question.")
    quiz.statut = "VALIDE_N1"
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)


@router.post("/{quiz_id}/tentatives", dependencies=[Depends(allow_user)])
def submit_quiz_attempt(
    quiz_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizAttemptRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.statut != "PUBLIE":
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    manager = bool({"manager", "admin", "superadmin"} & set(roles))
    if not manager and not _quiz_has_access(db, quiz, user):
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if not _quiz_currently_available(quiz):
        raise HTTPException(status_code=409, detail="Ce quiz n’est pas disponible à cette date.")

    answers = payload.get("answers")
    if not isinstance(answers, dict):
        raise HTTPException(status_code=422, detail="Les réponses doivent être transmises sous forme d’objet.")
    question_ids = {question["id"] for question in quiz.questions}
    if any(question_id not in question_ids for question_id in answers):
        raise HTTPException(status_code=422, detail="Une réponse cible une question inconnue.")
    missing_required = []
    for question in quiz.questions:
        question_id = question["id"]
        if not question.get("required"):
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
    if missing_required:
        raise HTTPException(status_code=422, detail="Répondez à toutes les questions obligatoires.")
    attempt = QuizAttempt(
        quiz_id=quiz.id,
        utilisateur_id=user.id,
        reponses=answers,
        note_sur_20=_score_quiz(quiz, answers),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return QuizAttemptRead.model_validate(attempt)


@router.post(
    "/generer",
    response_model=QuizGenerationDraft,
    dependencies=[Depends(allow_manager)],
)
def generate_quiz(
    request: QuizGenerationRequest,
    db: Session = Depends(obtenir_session),
) -> QuizGenerationDraft:
    course = db.get(Course, request.cours_id)
    module = db.get(CourseModule, request.module_id)
    if course is None or module is None or module.cours_id != course.id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")

    context = build_module_quiz_context(
        course,
        module,
        retrieval_query=" ".join(
            [request.titre, request.difficulte, *request.types_question]
        ),
        question_count=request.nombre_questions,
    )
    draft = generate_quiz_draft(request, context)
    try:
        _validate_quiz_settings(draft.settings, [question.model_dump() for question in draft.questions])
    except HTTPException as error:
        raise HTTPException(
            status_code=502,
            detail="Une question générée ne respecte pas les règles du quiz. Relancez la génération.",
        ) from error
    return draft

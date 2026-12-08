from __future__ import annotations

import math
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import ValidationError
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import RoleChecker, decode_access_token, get_roles
from app.config import settings
from app.models.entities import (
    Course,
    CourseModule,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizAttemptSession,
    User,
)
from app.routers.courses.dependencies import current_user
from app.routers.courses.cours import require_course_editor, verifier_course_editor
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
    QuizAttemptSessionRead,
    QuizAttemptSubmissionRead,
    CourseQuizTrackingRead,
    CourseQuizTrackingParticipantsRead,
    CourseQuizPendingParticipantsRead,
    QuizTrackingQuestionFailureRead,
    QuizTrackingParticipantRead,
    QuizTrackingQuestionRead,
)
from app.services.assessments.quiz_generation_context import build_module_quiz_context
from app.services.assessments.quiz_generation import generate_quiz_draft
from app.services.assessments.quiz_image_storage import (
    quiz_option_image_path,
    save_quiz_option_image,
)
from app.services.assessments.quiz_attempt_service import finaliser_tentatives_quiz_expirees
from app.services.assessments.quiz_publication_service import (
    publish_quiz_now,
    unpublish_quiz,
    update_quiz_schedule,
)
from app.services.courses.course_publication_service import learner_has_course_access
from app.services.integrations.gpao_groups import (
    GpaoGroupsConfigurationError,
    list_all_assignable_users,
    list_group_users,
)
from sqlalchemy.exc import SQLAlchemyError
from app.services.identity.user_access_service import manager_course_filter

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
    "VISUAL_IDENTIFICATION",
    "FORM",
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


@router.post("/options/images", dependencies=[Depends(allow_manager)])
async def upload_quiz_option_image(file: UploadFile = File(...)) -> dict[str, str]:
    path = await save_quiz_option_image(file)
    return {"url": f"/quizzes/options/images/{path.stem}"}


@router.get("/options/images/{image_id}", dependencies=[Depends(allow_user)])
def get_quiz_option_image(image_id: str):
    path = quiz_option_image_path(image_id)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Image de réponse introuvable.")
    media_type = {
        ".jpg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".bmp": "image/bmp",
        ".avif": "image/avif",
        ".svg": "image/svg+xml",
    }[path.suffix]
    return FileResponse(
        path,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
    )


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
    max_score = settings.get("maxScore", 20)
    if isinstance(max_score, bool) or not isinstance(max_score, (int, float)):
        raise HTTPException(status_code=422, detail="La note maximale est invalide.")
    try:
        decimal_max_score = Decimal(str(max_score))
    except InvalidOperation as error:
        raise HTTPException(status_code=422, detail="La note maximale est invalide.") from error
    if (
        not decimal_max_score.is_finite()
        or decimal_max_score <= 0
        or decimal_max_score > Decimal("999.99")
        or decimal_max_score != decimal_max_score.quantize(Decimal("0.01"))
    ):
        raise HTTPException(
            status_code=422,
            detail="La note maximale doit être comprise entre 0,01 et 999,99, avec au plus deux décimales.",
        )
    if "passingScore" in settings:
        passing_score = settings["passingScore"]
        if isinstance(passing_score, bool) or not isinstance(passing_score, (int, float)):
            raise HTTPException(status_code=422, detail="La note seuil accepté est invalide.")
        try:
            decimal_passing_score = Decimal(str(passing_score))
        except InvalidOperation as error:
            raise HTTPException(status_code=422, detail="La note seuil accepté est invalide.") from error
        if (
            not decimal_passing_score.is_finite()
            or decimal_passing_score < 0
            or decimal_passing_score > decimal_max_score
            or decimal_passing_score != decimal_passing_score.quantize(Decimal("0.01"))
        ):
            raise HTTPException(
                status_code=422,
                detail="La note seuil accepté doit être comprise entre 0 et la note maximale, avec au plus deux décimales.",
            )
    if settings.get("scoreMode", "CUSTOM") == "RANDOM" and decimal_max_score * 100 < len(questions):
        raise HTTPException(
            status_code=422,
            detail="La note maximale doit permettre d’attribuer au moins 0,01 point à chaque question.",
        )
    score_mode = settings.get("scoreMode", "CUSTOM")
    if not settings.get("questionBank", False) and score_mode == "RANDOM":
        question_points = settings.get("questionPoints")
        if question_points is not None:
            question_ids = {question["id"] for question in questions}
            if not isinstance(question_points, dict) or set(question_points) != question_ids:
                raise HTTPException(status_code=422, detail="La répartition des points par question est invalide.")
            try:
                scores = [Decimal(str(value)) for value in question_points.values()]
            except InvalidOperation as error:
                raise HTTPException(status_code=422, detail="La répartition des points par question est invalide.") from error
            if any(not score.is_finite() or score < 0 for score in scores):
                raise HTTPException(status_code=422, detail="Les points attribués doivent être positifs ou nuls.")
            if abs(sum(scores, Decimal("0")) - decimal_max_score) > Decimal("0.001"):
                raise HTTPException(
                    status_code=422,
                    detail="Le total attribué aux questions doit être égal à la note maximale configurée.",
                )
    elif not settings.get("questionBank", False):
        try:
            scores = [Decimal(str(question.get("points", 0))) for question in questions]
        except InvalidOperation as error:
            raise HTTPException(status_code=422, detail="Les points attribués aux questions sont invalides.") from error
        if any(not score.is_finite() or score < 0 for score in scores):
            raise HTTPException(status_code=422, detail="Les points attribués doivent être positifs ou nuls.")
        if abs(sum(scores, Decimal("0")) - decimal_max_score) > Decimal("0.001"):
            raise HTTPException(
                status_code=422,
                detail="Le total attribué aux questions doit être égal à la note maximale configurée.",
            )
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
        if question_type == "FORM":
            image_url = question.get("imageUrl") or ""
            prefix = "/quizzes/options/images/"
            image_path = None
            if image_url.startswith(prefix) and "/" not in image_url[len(prefix):]:
                try:
                    image_path = quiz_option_image_path(image_url[len(prefix):])
                except HTTPException:
                    image_path = None
            form_fields = question.get("formFields") or []
            field_ids = [field["id"] for field in form_fields]
            if (
                image_path is None
                or not image_path.is_file()
                or not form_fields
                or len(field_ids) != len(set(field_ids))
                or any(not field["label"].strip() or not field["correctAnswer"].strip() for field in form_fields)
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question formulaire {index} doit avoir une image et des champs avec leurs réponses attendues.",
                )
            for field in form_fields:
                if field["type"] == "NUMBER":
                    try:
                        Decimal(field["correctAnswer"])
                    except (InvalidOperation, ValueError):
                        raise HTTPException(
                            status_code=422,
                            detail=f"La réponse attendue du champ « {field['label']} » doit être numérique.",
                        ) from None
            continue
        if question_type in {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "VISUAL_IDENTIFICATION", "TRUE_FALSE", "DROPDOWN"}:
            if len(options) < 2 or any(
                not (
                    (option.get("imageUrl") or "")
                    if question_type == "VISUAL_IDENTIFICATION"
                    else option["label"]
                ).strip()
                for option in options
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir au moins deux choix renseignés.",
                )
        if question_type in {"SINGLE_CHOICE", "MULTIPLE_CHOICE", "VISUAL_IDENTIFICATION", "TRUE_FALSE", "DROPDOWN"}:
            correct_ids = set(question["correctOptionIds"])
            option_ids = {option["id"] for option in options}
            if not correct_ids or not correct_ids.issubset(option_ids):
                raise HTTPException(
                    status_code=422,
                    detail=f"Indiquez une réponse correcte valide pour la question {index}.",
                )
            if question_type == "MULTIPLE_CHOICE" and len(correct_ids) < 2:
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir au moins deux réponses correctes.",
                )
            if question_type in {"SINGLE_CHOICE", "VISUAL_IDENTIFICATION", "TRUE_FALSE", "DROPDOWN"} and len(correct_ids) != 1:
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
                "points",
            ):
                item.pop(key, None)
            if "formFields" in item:
                item["formFields"] = [
                    {key: value for key, value in field.items() if key != "correctAnswer"}
                    for field in item["formFields"]
                ]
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
            "maxScore",
            "passingGrade",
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
            "date_fin_publication": quiz.date_fin_publication,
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
    attempts_used = db.scalar(
        select(func.count(QuizAttempt.id)).where(
            QuizAttempt.quiz_id == quiz.id,
            QuizAttempt.utilisateur_id == user.id,
        )
    ) or 0
    attempts_allowed = (quiz.settings or {}).get("attemptsAllowed", 1)
    if attempts_used >= attempts_allowed:
        raise HTTPException(
            status_code=409,
            detail="Le nombre de tentatives autorisé pour ce QCM est atteint.",
        )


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


def _quiz_question_points(quiz: Quiz, answers: dict[str, Any]) -> list[tuple[dict[str, Any], float, bool]]:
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
        results.append({
            "id": str(field["id"]),
            "label": str(field["label"]),
            "reussie": correct,
            "points_obtenus": float(points_per_field if correct else Decimal("0")),
            "points_possibles": float(points_per_field),
        })
    return results


def _quiz_question_tracking(quiz: Quiz, answers: dict[str, Any]) -> list[dict[str, Any]]:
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
    quiz: Quiz,
    attempts: list[QuizAttempt],
    grading_method: str,
) -> list[dict[str, Any]]:
    if not attempts:
        return []
    _, selected_attempt = _effective_quiz_grade(attempts, grading_method)
    return _quiz_question_tracking(quiz, selected_attempt.reponses)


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
        statut="BROUILLON" if settings.get("questionBank") is True else "VALIDE_N1",
    )


def _validate_module(db: Session, course_id: str | None, module_id: str | None) -> None:
    if not module_id:
        return
    module = db.get(CourseModule, module_id)
    if module is None or module.cours_id != course_id:
        raise HTTPException(status_code=422, detail="Le module sélectionné n'appartient pas à ce cours.")


def _verifier_editeur_quiz(
    quiz: Quiz,
    db: Session,
    user: User,
    roles: list[str],
) -> None:
    if "admin" in roles or "superadmin" in roles:
        return
    if quiz.cours_id:
        verifier_course_editor(quiz.cours_id, db, user, roles)
    elif quiz.cree_par != user.id:
        raise HTTPException(status_code=403, detail="Vous n’êtes pas autorisé à modifier ce QCM.")


@router.get("", dependencies=[Depends(allow_assessment_reader)])
def list_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[QuizRead]:
    statement = select(Quiz)
    if "admin" not in roles and "superadmin" not in roles:
        statement = statement.where(
            or_(
                Quiz.cours_id.in_(
                    select(Course.id).where(
                        manager_course_filter(db, user.matricule)
                    )
                ),
                (Quiz.cours_id.is_(None)) & (Quiz.cree_par == user.id),
            )
        )
    return [
        _read_quiz(quiz, reveal_answers=True)
        for quiz in db.scalars(statement.order_by(Quiz.cree_le.desc())).all()
    ]


@router.get("/mes", dependencies=[Depends(allow_manager)])
def list_my_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[QuizRead]:
    statement = select(Quiz)
    if "admin" not in roles and "superadmin" not in roles:
        statement = statement.where(
            or_(
                Quiz.cours_id.in_(
                    select(Course.id).where(
                        manager_course_filter(db, user.matricule)
                    )
                ),
                (Quiz.cours_id.is_(None)) & (Quiz.cree_par == user.id),
            )
        )
    quizzes = db.scalars(statement.order_by(Quiz.cree_le.desc())).all()
    return [_read_quiz(quiz, reveal_answers=True) for quiz in quizzes]


@router.get("/generation-config", dependencies=[Depends(allow_manager)])
def quiz_generation_config() -> dict[str, str]:
    return {"provider": "Groq", "model": settings.groq_model}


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
        attempts = attempts_by_quiz.get(quiz.id, [])
        read.settings["attemptsUsed"] = len(attempts)
        if attempts:
            read.settings["lastAttempt"] = QuizAttemptSubmissionRead.model_validate(
                attempts[0]
            ).model_dump(mode="json", exclude={"note_sur_20"})
        visible.append(read)
    return visible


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
        grading_method = (quiz.settings or {}).get("gradingMethod", "HIGHEST")
        learner_grades = [
            _effective_quiz_grade(attempts, grading_method)[0]
            for attempts in attempts_by_quiz_user.get(quiz.id, {}).values()
        ]
        learner_count = len(learner_grades)
        audience_count = audience_counts.get(quiz.id, 0)
        tracking.append(
            CourseQuizTrackingRead(
                quiz_id=quiz.id,
                titre=quiz.titre,
                nombre_questions=len(quiz.questions or []),
                nombre_apprenants=audience_count,
                participation=learner_count,
                en_attente=max(0, audience_count - learner_count),
                note_min=round(min(learner_grades), 2) if learner_count else None,
                note_max=round(max(learner_grades), 2) if learner_count else None,
                note_moyenne=round(sum(learner_grades) / learner_count, 2)
                if learner_count
                else None,
            )
        )
    return tracking


@router.get(
    "/cours/{course_id}/quiz/{quiz_id}/questions",
    response_model=list[QuizTrackingQuestionFailureRead],
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_quiz_question_failures(
    course_id: str,
    quiz_id: str,
    db: Session = Depends(obtenir_session),
) -> list[QuizTrackingQuestionFailureRead]:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    attempt_rows = db.execute(
        select(QuizAttempt, User)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
        .order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_user: dict[str, tuple[User, list[QuizAttempt]]] = {}
    for attempt, user in attempt_rows:
        attempts_by_user.setdefault(user.id, (user, []))[1].append(attempt)
    assignments = db.scalars(
        select(QuizAssignment).where(QuizAssignment.quiz_id == quiz_id)
    ).all()
    assignment_by_user = {assignment.utilisateur_id: assignment for assignment in assignments}

    grading_method = (quiz.settings or {}).get("gradingMethod", "HIGHEST")
    failures_by_question = {str(question["id"]): 0 for question in quiz.questions or []}
    failed_participants_by_question: dict[str, list[dict[str, str]]] = {
        question_id: [] for question_id in failures_by_question
    }
    for user, user_attempts in attempts_by_user.values():
        if grading_method == "AVERAGE":
            effective_attempts = user_attempts
        else:
            effective_attempts = [_effective_quiz_grade(user_attempts, grading_method)[1]]
        for question in quiz.questions or []:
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
        for question in quiz.questions or []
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
) -> CourseQuizTrackingParticipantsRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    attempt_rows = db.execute(
        select(QuizAttempt, User)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
        .order_by(QuizAttempt.soumise_le)
    ).all()
    attempts_by_user: dict[str, tuple[User, list[QuizAttempt]]] = {}
    for attempt, user in attempt_rows:
        attempts_by_user.setdefault(user.id, (user, []))[1].append(attempt)

    assignments = db.scalars(
        select(QuizAssignment).where(QuizAssignment.quiz_id == quiz_id)
    ).all()
    assignment_by_user = {assignment.utilisateur_id: assignment for assignment in assignments}
    sessions_by_user: dict[str, list[QuizAttemptSession]] = {}
    for attempt_session in db.scalars(
        select(QuizAttemptSession)
        .where(
            QuizAttemptSession.quiz_id == quiz_id,
            QuizAttemptSession.soumise_le.is_not(None),
        )
        .order_by(QuizAttemptSession.demarree_le)
    ).all():
        sessions_by_user.setdefault(attempt_session.utilisateur_id, []).append(
            attempt_session
        )
    grading_method = (quiz.settings or {}).get("gradingMethod", "HIGHEST")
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
                        quiz,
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
) -> CourseQuizPendingParticipantsRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or quiz.cours_id != course_id or (quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=404, detail="Quiz introuvable pour ce cours.")

    course = db.get(Course, course_id)
    course_assignee_ids = (
        {assignment.utilisateur_id for assignment in course.assignations}
        if course is not None
        else set()
    )
    assignments = db.scalars(
        select(QuizAssignment)
        .where(QuizAssignment.quiz_id == quiz_id)
        .order_by(QuizAssignment.nom, QuizAssignment.matricule)
    ).all()
    attempt_rows = db.execute(
        select(QuizAttempt.utilisateur_id, User.matricule)
        .join(User, User.id == QuizAttempt.utilisateur_id)
        .where(QuizAttempt.quiz_id == quiz_id)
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
            not course_assignee_ids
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
    read = _read_quiz(quiz, reveal_answers=False)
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
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    settings, questions = _canonical_request(payload)
    course_id = settings.get("courseId")
    course = db.get(Course, course_id) if course_id else None
    if course_id and course is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    if course_id:
        verifier_course_editor(course_id, db, user, roles)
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


@router.post(
    "/{quiz_id}/dupliquer-vers/{course_id}",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def duplicate_quiz_to_course(
    quiz_id: str,
    course_id: str,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    source_quiz = db.get(Quiz, quiz_id)
    if source_quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(source_quiz, db, user, roles)
    if (source_quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=422, detail="Une banque de questions ne peut pas être dupliquée comme quiz.")
    if not source_quiz.cours_id:
        raise HTTPException(status_code=422, detail="Le quiz doit être associé à un cours pour être dupliqué.")

    source_course = db.get(Course, source_quiz.cours_id)
    target_course = db.get(Course, course_id)
    if source_course is None or target_course is None:
        raise HTTPException(status_code=404, detail="Cours source ou cible introuvable.")
    perimeter = ("processus_id", "ligne_id", "plan_id", "fonction_id")
    if any(getattr(source_course, field) != getattr(target_course, field) for field in perimeter):
        raise HTTPException(
            status_code=422,
            detail="Le cours cible doit avoir le même processus, la même ligne, le même plan et la même fonction.",
        )
    if target_course.statut == "ARCHIVE":
        raise HTTPException(status_code=409, detail="Un cours archivé ne peut pas recevoir de quiz.")

    settings = dict(source_quiz.settings or {})
    source_module = db.get(CourseModule, source_quiz.module_id) if source_quiz.module_id else None
    target_module_id = None
    if source_module is not None:
        target_modules = db.scalars(
            select(CourseModule).where(CourseModule.cours_id == target_course.id)
        ).all()
        matching_module = next(
            (
                module
                for module in target_modules
                if module.titre.strip().casefold() == source_module.titre.strip().casefold()
            ),
            None,
        )
        target_module_id = matching_module.id if matching_module else None

    target_quizzes = db.scalars(
        select(Quiz).where(Quiz.cours_id == target_course.id)
    ).all()
    target_quiz_count = sum(
        1
        for target_quiz in target_quizzes
        if not (target_quiz.settings or {}).get("questionBank")
    )
    target_position = target_quiz_count + 1
    target_course_slug = (
        unicodedata.normalize("NFKD", target_course.titre)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    target_course_slug = re.sub(r"[^a-z0-9]+", "-", target_course_slug).strip("-") or "cours"
    suffix = f"quiz--{target_position}"
    target_course_slug = target_course_slug[: 255 - len(suffix)].rstrip("-")
    settings["title"] = f"quiz-{target_course_slug}-{target_position}"
    settings["courseId"] = target_course.id
    settings["moduleId"] = target_module_id or ""
    settings["assignedUserIds"] = []
    settings["assignedGroupIds"] = []
    settings["allUsers"] = False
    settings["excludedUserIds"] = []
    settings["availableFrom"] = ""
    settings["availableUntil"] = ""
    questions = [dict(question) for question in source_quiz.questions]
    _validate_module(db, target_course.id, target_module_id)
    _validate_quiz_settings(settings, questions)
    quiz = _create_quiz(settings, questions, _user_id(token, db))
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)


@router.put("/{quiz_id}", dependencies=[Depends(allow_manager)])
def update_quiz(
    quiz_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    if quiz.statut not in {"BROUILLON", "VALIDE_N1", "PLANIFIE"}:
        raise HTTPException(
            status_code=409,
            detail="Seuls les brouillons, quiz validés ou planifiés peuvent être modifiés.",
        )
    settings, questions = _canonical_request(payload, allow_empty_questions=True)
    course_id = settings.get("courseId")
    course = db.get(Course, course_id) if course_id else None
    if course_id and course is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    if course_id:
        verifier_course_editor(course_id, db, user, roles)
    elif "admin" not in roles and "superadmin" not in roles and quiz.cree_par != user.id:
        raise HTTPException(
            status_code=403,
            detail="Un QCM sans cours ne peut être modifié que par son créateur.",
        )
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
    if quiz.statut == "PLANIFIE":
        quiz.statut = "VALIDE_N1"
        quiz.date_publication_prevue = None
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
def delete_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> None:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    if quiz.statut not in {"BROUILLON", "VALIDE_N1", "PLANIFIE"}:
        raise HTTPException(
            status_code=409,
            detail="Seuls les brouillons, quiz validés ou planifiés peuvent être supprimés.",
        )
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
    _verifier_editeur_quiz(quiz, db, user, roles)
    try:
        quiz = publish_quiz_now(db, quiz_id)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)


@router.post("/{quiz_id}/depublier", dependencies=[Depends(allow_manager)])
def unpublish_quiz_route(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    try:
        quiz = unpublish_quiz(db, quiz_id)
    except ValueError as error:
        if db.get(Quiz, quiz_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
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
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    allow_override = bool({"manager", "admin", "superadmin"} & set(roles))
    is_published = quiz is not None and quiz.statut == "PUBLIE"
    audience = {
        "assignedUserIds": schedule.assignedUserIds,
        "assignedGroupIds": schedule.assignedGroupIds,
        "allUsers": schedule.allUsers,
        "excludedUserIds": schedule.excludedUserIds,
    }
    assignees = (
        []
        if is_published
        else _resolve_quiz_assignments(audience, gpao, reference)
    )
    if schedule.date_publication_prevue is not None and not assignees and not is_published:
        raise HTTPException(
            status_code=422,
            detail="Assignez au moins un destinataire avant la publication.",
        )
    try:
        quiz = update_quiz_schedule(
            db,
            quiz_id,
            user.id,
            schedule,
            assignees,
            allow_override=allow_override,
        )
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
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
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
            QuizAttemptSession.soumise_le.is_(None),
        )
        .order_by(QuizAttemptSession.demarree_le.desc())
    )
    if session is None:
        session = QuizAttemptSession(
            quiz_id=quiz.id,
            utilisateur_id=user.id,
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


@router.post(
    "/generer",
    response_model=QuizGenerationDraft,
    dependencies=[Depends(allow_manager)],
)
def generate_quiz(
    request: QuizGenerationRequest,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizGenerationDraft:
    course = db.get(Course, request.cours_id)
    module = db.get(CourseModule, request.module_id)
    if course is None or module is None or module.cours_id != course.id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")
    verifier_course_editor(course.id, db, user, roles)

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

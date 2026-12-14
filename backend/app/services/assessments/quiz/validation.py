from __future__ import annotations

from datetime import datetime

from decimal import Decimal, InvalidOperation

from typing import Any

from fastapi import HTTPException, status

from pydantic import ValidationError

from sqlalchemy import select

from sqlalchemy.orm import Session

from app.config import settings

from app.models.entities import CourseModule, Quiz, User

from app.routers.courses.cours import verifier_course_editor

from app.schemas.entities import AssessmentDraftCreate, AssessmentDraftUpdate, AssessmentQuestion, QuizCreate

from app.services.assessments.quiz.image_storage import quiz_option_image_exists

from app.services.integrations.gpao_groups import GpaoGroupsConfigurationError, list_all_assignable_users, list_group_users

from sqlalchemy.exc import SQLAlchemyError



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
            image_exists = False
            if image_url.startswith(prefix) and "/" not in image_url[len(prefix):]:
                try:
                    image_exists = quiz_option_image_exists(image_url[len(prefix):])
                except HTTPException:
                    image_exists = False
            form_fields = question.get("formFields") or []
            field_ids = [field["id"] for field in form_fields]
            if (
                not image_exists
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

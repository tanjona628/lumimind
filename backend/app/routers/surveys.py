from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.dependencies import RoleChecker, decode_access_token, get_roles
from app.models.entities import Survey, SurveyCompletion, SurveyResponse, User
from app.schemas.entities import (
    SurveyPublicationScheduleUpdate,
    SurveyDraftCreate,
    SurveyMessagesUpdate,
    SurveyRead,
    SurveyCorrectionRequest,
    SurveyResponseSubmission,
)
from app.services.assessments.assessment_publication_service import (
    publish_survey_now,
    update_survey_schedule,
)
from app.routers.survey_structure import router as survey_structure_router
from app.routers.survey_permissions import require_survey_manager_scope
from app.services.assessments.survey_hierarchy_service import replace_groups, serialize_groups
from app.services.assessments.survey_logic import validate_condition, visible_survey_items
from app.services.assessments.survey_matricule_import import (
    MAX_MATRICULE_FILE_BYTES,
    MatriculeImportError,
    comparer_matricules_en_base,
    formater_resultat_import_matricules,
    lire_et_nettoyer_fichier_matricules,
)
from app.routers.courses.dependencies import current_user
from app.services.integrations.gpao_groups import GpaoGroupsConfigurationError
from app.services.identity.user_access_service import manager_can_manage_survey

router = APIRouter(prefix="/api/surveys", tags=["Sondages"])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_assessment_reader = RoleChecker(["manager", "admin", "superadmin"])
PRIVILEGED_ROLES = {"manager", "admin", "superadmin"}
OTHER_OPTION_ID = "__OTHER__"
SINGLE_CHOICE_TYPES = {
    "SINGLE_CHOICE",
    "SINGLE_CHOICE_COMMENT",
    "DROPDOWN",
    "YES_NO",
    "FIVE_RADIO",
    "GENDER",
}
MULTIPLE_CHOICE_TYPES = {"MULTIPLE_CHOICE", "MULTIPLE_CHOICE_COMMENT"}
OTHER_OPTION_TYPES = SINGLE_CHOICE_TYPES | MULTIPLE_CHOICE_TYPES


@router.post(
    "/verification-matricules",
    dependencies=[Depends(allow_manager)],
)
async def verifier_matricules_sondage(
    file: UploadFile = File(...),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
) -> dict[str, Any]:
    if gpao is None:
        raise HTTPException(
            status_code=503,
            detail="La base GPAO n’est pas configurée; impossible de vérifier les matricules.",
        )
    try:
        content = await file.read(MAX_MATRICULE_FILE_BYTES + 1)
    except OSError as error:
        raise HTTPException(
            status_code=400,
            detail="Impossible de lire le fichier transmis.",
        ) from error

    try:
        parsed = lire_et_nettoyer_fichier_matricules(file.filename, content)
    except MatriculeImportError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    try:
        users = comparer_matricules_en_base(gpao, parsed.matricules)
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(
            status_code=503,
            detail="La vérification des matricules dans la base GPAO a échoué.",
        ) from error

    return formater_resultat_import_matricules(parsed, users)


def _require_survey_learner(roles: list[str] = Depends(get_roles)) -> None:
    if not ({"apprenant"} | PRIVILEGED_ROLES).intersection(roles):
        raise HTTPException(status_code=403, detail="Cette action est réservée aux participants.")


def _survey_has_access(
    db: Session,
    survey: Survey,
    user: User,
    token: dict[str, Any],
) -> bool:
    creation = (survey.settings or {}).get("managerCreation") or {}
    if not isinstance(creation, dict):
        return False
    raw_assignment = creation.get("assignation")
    if raw_assignment is None:
        return True
    assignment = raw_assignment
    if not isinstance(assignment, dict):
        return False
    user_ids = {
        value.strip().lower()
        for value in assignment.get("userIds", [])
        if isinstance(value, str)
    }
    excluded_ids = {
        value.strip().lower()
        for value in assignment.get("excludedUserIds", [])
        if isinstance(value, str)
    }
    group_ids = {value for value in assignment.get("groupIds", []) if isinstance(value, str)}
    if not assignment.get("allUsers") and not user_ids and not group_ids:
        return True
    identifiers = {user.id.strip().lower(), user.keycloak_subject.strip().lower()}
    if user.matricule:
        identifiers.add(user.matricule.strip().lower())
    if identifiers.intersection(excluded_ids):
        return False
    if assignment.get("allUsers"):
        return True
    if identifiers.intersection(user_ids):
        return True
    token_groups = token.get("groups", [])
    return isinstance(token_groups, list) and bool(
        group_ids.intersection(value for value in token_groups if isinstance(value, str))
    )


def _survey_available(survey: Survey) -> bool:
    if survey.statut != "PUBLIE":
        return False
    now = datetime.now(timezone.utc)
    for key, is_start in (("availableFrom", True), ("availableUntil", False)):
        raw_value = (survey.settings or {}).get(key)
        if not raw_value:
            continue
        try:
            value = datetime.fromisoformat(str(raw_value))
        except ValueError:
            return False
        value = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        if (is_start and now < value) or (not is_start and now >= value):
            return False
    return True


def _participant_survey_data(survey: Survey) -> dict[str, Any]:
    result = _read(survey).model_dump(mode="json")
    result["settings"].pop("managerCreation", None)
    for group in result["groups"]:
        for question in group["questions"]:
            for key in (
                "correctOptionIds",
                "correctMatrix",
                "correctAnswer",
                "feedbackCorrect",
                "feedbackIncorrect",
            ):
                question.pop(key, None)
            for field in question.get("formFields", []):
                field.pop("correctAnswer", None)
    return result


def _has_answer(value: Any) -> bool:
    if value is None or value == "":
        return False
    if isinstance(value, dict):
        return any(_has_answer(item) for item in value.values())
    if isinstance(value, list):
        return any(_has_answer(item) for item in value)
    return True


def _format_export_value(value: Any, labels: dict[str, str]) -> str:
    if value is None or value == "":
        return ""
    if isinstance(value, bool):
        return "Oui" if value else "Non"
    if isinstance(value, list):
        return "; ".join(
            formatted for item in value
            if (formatted := _format_export_value(item, labels))
        )
    if isinstance(value, dict):
        return "; ".join(
            f"{labels.get(str(key), str(key))}: {formatted}"
            for key, item in value.items()
            if (formatted := _format_export_value(item, labels))
        )
    if isinstance(value, str):
        return labels.get(value, value)
    if isinstance(value, (int, float)):
        return str(value)
    return json.dumps(value, ensure_ascii=False, default=str)


def _format_survey_export_answer(
    question: dict[str, Any],
    answers: dict[str, Any],
) -> str:
    question_id = question["id"]
    labels: dict[str, str] = {}
    for collection in ("options", "matrixRows", "matrixColumns", "subQuestions", "formFields"):
        for item in question.get(collection, []):
            if isinstance(item, dict) and isinstance(item.get("id"), str):
                labels[item["id"]] = str(item.get("label") or item["id"])
    if question.get("allowOther") is True and question.get("type") in OTHER_OPTION_TYPES:
        labels[OTHER_OPTION_ID] = "Autre"

    formatted = _format_export_value(answers.get(question_id), labels)
    related = []
    prefix = f"{question_id}::"
    for key, value in answers.items():
        if key.startswith(prefix) and _has_answer(value):
            field_id = key[len(prefix):]
            label = labels.get(field_id, "Autre" if field_id == "other" else field_id)
            related.append(f"{label}: {_format_export_value(value, labels)}")
    return "; ".join([item for item in [formatted, *related] if item])


def _validate_response_answers(
    groups: list[dict[str, Any]],
    answers: dict[str, Any],
) -> dict[str, Any]:
    questions = [
        question
        for group in groups
        for question in group.get("questions", [])
    ]
    questions_by_id = {question["id"]: question for question in questions}
    allowed_keys = set(questions_by_id)
    for question in questions:
        question_id = question["id"]
        question_type = question.get("type")
        if question.get("allowOther") is True and question_type in OTHER_OPTION_TYPES:
            allowed_keys.add(f"{question_id}::other")
        if question["type"] in {"SINGLE_CHOICE_COMMENT"}:
            allowed_keys.add(f"{question_id}::comment")
        if question["type"] == "MULTIPLE_CHOICE_COMMENT":
            allowed_keys.update(
                f"{question_id}::{option['id']}"
                for option in question.get("options", [])
            )
        if question["type"] in {"MULTIPLE_SHORT_TEXT", "MULTIPLE_NUMERIC"}:
            allowed_keys.update(
                f"{question_id}::{item['id']}"
                for item in question.get("subQuestions", [])
            )
        if question["type"] in {"MATRIX_NUMBERS", "MATRIX_TEXTS"}:
            allowed_keys.update(
                f"{question_id}::{row['id']}"
                for row in question.get("matrixRows", [])
            )

    if set(answers).difference(allowed_keys):
        raise HTTPException(status_code=422, detail="Une réponse cible un champ inconnu.")

    visible_groups, visible_question_ids, _ = visible_survey_items(groups, answers)
    del visible_groups
    hidden_keys = {
        key for key in answers
        if key.split("::", 1)[0] not in visible_question_ids
    }
    if hidden_keys:
        raise HTTPException(
            status_code=422,
            detail="Une réponse a été transmise pour une question masquée.",
        )

    for question_id in visible_question_ids:
        question = questions_by_id[question_id]
        question_type = question.get("type")
        value = answers.get(question_id)
        options = {item["id"] for item in question.get("options", [])}
        allow_other = question.get("allowOther") is True and question_type in OTHER_OPTION_TYPES
        allowed_options = options | ({OTHER_OPTION_ID} if allow_other else set())
        if question_type in SINGLE_CHOICE_TYPES and _has_answer(value):
            if not isinstance(value, str) or value not in allowed_options:
                raise HTTPException(status_code=422, detail="Une réponse à choix unique est invalide.")
        if question_type in MULTIPLE_CHOICE_TYPES and _has_answer(value):
            if not isinstance(value, list) or any(
                not isinstance(option_id, str) or option_id not in allowed_options
                for option_id in value
            ):
                raise HTTPException(status_code=422, detail="Une réponse à choix multiples est invalide.")
        other_key = f"{question_id}::other"
        other_selected = value == OTHER_OPTION_ID or (
            isinstance(value, list) and OTHER_OPTION_ID in value
        )
        if other_selected:
            other_text = answers.get(other_key)
            if not isinstance(other_text, str) or not other_text.strip():
                raise HTTPException(status_code=422, detail="Veuillez préciser votre réponse « Autre ».")
            if len(other_text) > 2000:
                raise HTTPException(status_code=422, detail="La réponse « Autre » est trop longue.")
        elif other_key in answers:
            raise HTTPException(
                status_code=422,
                detail="Une précision « Autre » doit être associée à ce choix.",
            )
        if question_type in {"TEXT_DISPLAY", "EQUATION"}:
            if _has_answer(value):
                raise HTTPException(status_code=422, detail="Ce type de question ne reçoit pas de réponse.")

        if question.get("required") and question_type not in {"TEXT_DISPLAY", "EQUATION"}:
            if question_type in {"MULTIPLE_SHORT_TEXT", "MULTIPLE_NUMERIC"}:
                field_ids = [item["id"] for item in question.get("subQuestions", [])]
                missing = any(not _has_answer(answers.get(f"{question_id}::{field_id}")) for field_id in field_ids)
            elif question_type in {"MATRIX_NUMBERS", "MATRIX_TEXTS"}:
                row_ids = [row["id"] for row in question.get("matrixRows", [])]
                missing = any(not _has_answer(answers.get(f"{question_id}::{row_id}")) for row_id in row_ids)
            elif question_type.startswith("MATRIX"):
                matrix = value if isinstance(value, dict) else {}
                missing = any(
                    not _has_answer(matrix.get(row["id"]))
                    for row in question.get("matrixRows", [])
                )
            else:
                missing = not _has_answer(value)
            if missing:
                raise HTTPException(
                    status_code=422,
                    detail=f"La question obligatoire « {question.get('title', '')} » n’a pas de réponse.",
                )

    serialized = json.dumps(answers, ensure_ascii=False, separators=(",", ":"))
    if len(serialized) > 1_000_000:
        raise HTTPException(status_code=413, detail="Les réponses dépassent la taille autorisée.")
    return {
        key: value
        for key, value in answers.items()
        if key.split("::", 1)[0] in visible_question_ids
    }


def _creator_id(payload: dict[str, Any], db: Session) -> str:
    subject = str(payload.get("sub") or "")
    user = db.scalar(select(User).where(User.keycloak_subject == subject))
    if user is None:
        user = db.get(User, subject)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="L’utilisateur doit être provisionné avant de créer un sondage.",
        )
    return user.id


def _parse_draft(payload: dict[str, Any]) -> SurveyDraftCreate:
    try:
        draft = SurveyDraftCreate.model_validate(payload)
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors(include_context=False)) from error
    if not str(draft.settings.get("title", "")).strip():
        raise HTTPException(status_code=422, detail="Le titre du sondage est obligatoire.")
    response_limit = draft.settings.get("responseLimit")
    if response_limit is not None and (
        isinstance(response_limit, bool) or not isinstance(response_limit, int) or response_limit < 1
    ):
        raise HTTPException(
            status_code=422,
            detail="La limite de réponses doit être un nombre entier positif ou vide.",
        )
    if draft.settings.get("access", "LINK") not in {"PUBLIC", "LINK", "AUTHENTICATED"}:
        raise HTTPException(status_code=422, detail="Le mode d’accès au sondage est invalide.")
    if draft.settings.get("responseMode", "ANONYMOUS") not in {"ANONYMOUS", "IDENTIFIED"}:
        raise HTTPException(status_code=422, detail="Le mode de confidentialité est invalide.")
    if any(
        not isinstance(draft.settings.get(name, default), bool)
        for name, default in (
            ("oneResponsePerParticipant", True),
            ("allowSurveyEditingAfterPublication", False),
            ("randomizeQuestions", False),
            ("showProgressBar", True),
        )
    ):
        raise HTTPException(status_code=422, detail="Un paramètre de diffusion du sondage est invalide.")
    start, end = draft.settings.get("availableFrom"), draft.settings.get("availableUntil")
    try:
        start_date = datetime.fromisoformat(start) if start else None
        end_date = datetime.fromisoformat(end) if end else None
    except (TypeError, ValueError) as error:
        raise HTTPException(status_code=422, detail="Une date de disponibilité est invalide.") from error
    if start_date and end_date:
        if start_date.tzinfo is None and end_date.tzinfo is not None:
            start_date = start_date.replace(tzinfo=end_date.tzinfo)
        elif end_date.tzinfo is None and start_date.tzinfo is not None:
            end_date = end_date.replace(tzinfo=start_date.tzinfo)
        if start_date >= end_date:
            raise HTTPException(
                status_code=422,
                detail="La date de fermeture doit être postérieure à la date d’ouverture.",
            )
    questions = (
        [question for group in draft.groups for question in group.questions]
        if draft.groups
        else draft.questions
    )
    flat_question_ids = [question.id for question in draft.questions]
    grouped_question_ids = [question.id for question in questions]
    if draft.groups and draft.questions and flat_question_ids != grouped_question_ids:
        raise HTTPException(
            status_code=422,
            detail="La liste des questions doit correspondre à l’ordre des sections.",
        )
    question_ids = [question.id for question in questions]
    if len(question_ids) != len(set(question_ids)):
        raise HTTPException(status_code=422, detail="Chaque question doit avoir un identifiant unique.")

    preceding_ids: set[str] = set()
    groups_to_validate = (
        [(group.visibleIf, group.questions) for group in draft.groups]
        if draft.groups
        else [(None, draft.questions)]
    )
    for group_index, (group_condition, group_questions) in enumerate(groups_to_validate, start=1):
        if group_condition is not None:
            error = validate_condition(group_condition.model_dump(mode="json"), preceding_ids)
            if error:
                raise HTTPException(
                    status_code=422,
                    detail=f"La règle conditionnelle de la section {group_index} est invalide : {error}",
                )
        for question_index, question in enumerate(group_questions, start=1):
            if question.visibleIf is not None:
                error = validate_condition(question.visibleIf.model_dump(mode="json"), preceding_ids)
                if error:
                    raise HTTPException(
                        status_code=422,
                        detail=f"La règle conditionnelle de la question {question_index} est invalide : {error}",
                    )
            elif question.showIfQuestionId and (
                question.showIfQuestionId not in preceding_ids or not question.showIfValue.strip()
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La règle conditionnelle de la question {question_index} est invalide.",
                )
            preceding_ids.add(question.id)

    for index, question in enumerate(questions, start=1):
        if question.type in {"VISUAL_IDENTIFICATION", "FORM"}:
            raise HTTPException(
                status_code=422,
                detail="Les questions visuelles et formulaires sont disponibles uniquement dans les QCM.",
            )
        choice_ids = [item.id for item in question.options]
        row_ids = [item.id for item in question.matrixRows]
        column_ids = [item.id for item in question.matrixColumns]
        sub_question_ids = [item.id for item in question.subQuestions]
        if (
            len(choice_ids) != len(set(choice_ids))
            or len(row_ids) != len(set(row_ids))
            or len(column_ids) != len(set(column_ids))
            or len(sub_question_ids) != len(set(sub_question_ids))
        ):
            raise HTTPException(
                status_code=422,
                detail=f"Les choix et éléments de la question {index} doivent avoir des identifiants uniques.",
            )
        matrix_types = {
            "MATRIX",
            "MATRIX_5_RADIO",
            "MATRIX_10_RADIO",
            "MATRIX_INCREASE_NOCHANGE_DECREASE",
            "MATRIX_YES_NO_NA",
            "MATRIX_NUMBERS",
            "MATRIX_TEXTS",
            "MATRIX_DOUBLE_SCALE",
            "MATRIX_BY_COLUMN",
        }
        if question.type in matrix_types:
            row_only = question.type in {"MATRIX_NUMBERS", "MATRIX_TEXTS"}
            expected_columns = {
                "MATRIX_5_RADIO": 5,
                "MATRIX_10_RADIO": 10,
                "MATRIX_INCREASE_NOCHANGE_DECREASE": 3,
                "MATRIX_YES_NO_NA": 3,
                "MATRIX_DOUBLE_SCALE": 2,
            }.get(question.type)
            if (
                len(question.matrixRows) < 2
                or any(not item.label.strip() for item in question.matrixRows)
                or (
                    not row_only
                    and (
                        len(question.matrixColumns) < 2
                        or any(not item.label.strip() for item in question.matrixColumns)
                        or (expected_columns is not None and len(question.matrixColumns) != expected_columns)
                    )
                )
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"Le tableau de la question {index} doit avoir des lignes et colonnes renseignées.",
                )
        elif question.type in {
            "SINGLE_CHOICE",
            "SINGLE_CHOICE_COMMENT",
            "MULTIPLE_CHOICE",
            "MULTIPLE_CHOICE_COMMENT",
            "DROPDOWN",
            "YES_NO",
            "FIVE_RADIO",
            "GENDER",
            "RANKING",
        }:
            expected_options = 5 if question.type == "FIVE_RADIO" else None
            if len(question.options) < 2 or any(not option.label.strip() for option in question.options):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir au moins deux choix renseignés.",
                )
            if expected_options is not None and len(question.options) != expected_options:
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit contenir exactement cinq choix.",
                )
        if question.type in {"MULTIPLE_SHORT_TEXT", "MULTIPLE_NUMERIC"}:
            if (
                len(question.subQuestions) < 2
                or any(not item.label.strip() for item in question.subQuestions)
            ):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit contenir au moins deux champs renseignés.",
                )
        if question.type in {"RATING", "NPS", "NUMERIC"}:
            if question.minimum is None or question.maximum is None or question.minimum >= question.maximum:
                raise HTTPException(
                    status_code=422,
                    detail=f"L’échelle de la question {index} est invalide.",
                )
            if question.type == "NPS" and (question.minimum != 0 or question.maximum != 10):
                raise HTTPException(status_code=422, detail="Une échelle NPS doit aller de 0 à 10.")
    if not draft.questions:
        draft.questions = questions
    return draft


def _apply_plpf_category(settings: dict[str, Any]) -> None:
    manager_creation = settings.get("managerCreation")
    if not isinstance(manager_creation, dict):
        return
    classification = manager_creation.get("classification")
    if not isinstance(classification, dict):
        return
    labels = classification.get("libelles")
    if not isinstance(labels, dict):
        return
    processus = labels.get("processus")
    if isinstance(processus, str) and processus.strip():
        settings["category"] = processus.strip()


def _read(survey: Survey) -> SurveyRead:
    settings = {key: value for key, value in survey.settings.items() if key != "courseId"}
    groups = serialize_groups(survey)
    questions = [question for group in groups for question in group["questions"]]
    return SurveyRead.model_validate(
        {
            "id": survey.id,
            "cours_id": None,
            "schemaVersion": "1.0",
            "standard": "LUMIMIND_ASSESSMENT_V1",
            "kind": "SURVEY",
            "settings": settings,
            "questions": questions,
            "groups": groups,
            "statut": survey.statut,
            "date_publication_prevue": survey.date_publication_prevue,
            "publie_le": survey.publie_le,
            "commentaire_correction": survey.commentaire_correction,
            "cree_par": survey.cree_par,
            "cree_le": survey.cree_le,
            "mis_a_jour_le": survey.mis_a_jour_le,
        }
    )


@router.get("", dependencies=[Depends(allow_assessment_reader)])
def list_surveys(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[SurveyRead]:
    surveys = db.scalars(select(Survey).order_by(Survey.mis_a_jour_le.desc())).all()
    if not {"admin", "superadmin"}.intersection(roles):
        surveys = [
            survey
            for survey in surveys
            if manager_can_manage_survey(db, user.matricule, survey.settings or {})
        ]
    return [_read(survey) for survey in surveys]


@router.get("/mes", dependencies=[Depends(allow_manager)])
def list_my_surveys(
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[SurveyRead]:
    surveys = db.scalars(
        select(Survey)
        .where(Survey.cree_par == _creator_id(token, db))
        .order_by(Survey.mis_a_jour_le.desc())
    ).all()
    if not {"admin", "superadmin"}.intersection(roles):
        surveys = [
            survey
            for survey in surveys
            if manager_can_manage_survey(db, user.matricule, survey.settings or {})
        ]
    return [_read(survey) for survey in surveys]


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_survey(
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> SurveyRead:
    draft = _parse_draft(payload)
    settings = {key: value for key, value in draft.settings.items() if key != "courseId"}
    _apply_plpf_category(settings)
    if not {"admin", "superadmin"}.intersection(roles) and not manager_can_manage_survey(
        db, user.matricule, settings
    ):
        raise HTTPException(
            status_code=403,
            detail="Le sondage doit être classé dans un périmètre PLPF qui vous est attribué.",
        )
    title = str(settings["title"]).strip()
    survey = Survey(
        titre=title,
        description=str(settings.get("description") or ""),
        settings=settings,
        questions=[question.model_dump(mode="json") for question in draft.questions],
        statut="VALIDE_N1",
        cree_par=_creator_id(token, db),
    )
    db.add(survey)
    db.flush()
    _replace_survey_groups(db, survey, draft)
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.put(
    "/{survey_id}",
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def update_survey(
    survey_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut not in {"BROUILLON", "CORRECTION_REQUISE", "VALIDE_N1", "PUBLIE"}:
        raise HTTPException(
            status_code=409,
            detail="Seuls les brouillons, les sondages validés, publiés ou ceux à corriger peuvent être modifiés.",
        )
    if (
        survey.statut == "PUBLIE"
        and (survey.settings or {}).get("allowSurveyEditingAfterPublication") is not True
    ):
        raise HTTPException(
            status_code=409,
            detail="La modification de ce sondage publié n’est pas autorisée.",
        )
    draft = _parse_draft(payload)
    settings = {key: value for key, value in draft.settings.items() if key != "courseId"}
    _apply_plpf_category(settings)
    if not {"admin", "superadmin"}.intersection(roles) and not manager_can_manage_survey(
        db, user.matricule, settings
    ):
        raise HTTPException(
            status_code=403,
            detail="Le sondage doit rester dans un périmètre PLPF qui vous est attribué.",
        )
    survey.titre = str(draft.settings["title"]).strip()
    survey.description = str(settings.get("description") or "")
    survey.settings = settings
    _replace_survey_groups(db, survey, draft)
    if survey.statut != "PUBLIE":
        survey.statut = "VALIDE_N1"
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.put(
    "/{survey_id}/messages",
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def update_survey_messages(
    survey_id: str,
    payload: SurveyMessagesUpdate,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None or survey.cree_par != _creator_id(token, db):
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut != "PUBLIE":
        raise HTTPException(
            status_code=409,
            detail="Seuls les sondages publiés peuvent modifier leurs messages.",
        )
    settings = dict(survey.settings or {})
    settings["welcomeMessage"] = payload.welcomeMessage
    settings["completionMessage"] = payload.completionMessage
    survey.settings = settings
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.put(
    "/{survey_id}/planification",
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def schedule_survey_publication(
    survey_id: str,
    schedule: SurveyPublicationScheduleUpdate,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> SurveyRead:
    try:
        survey = update_survey_schedule(db, survey_id, _creator_id(token, db), schedule)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _read(survey)


@router.post(
    "/{survey_id}/publier",
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def publish_survey(
    survey_id: str,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> SurveyRead:
    try:
        survey = publish_survey_now(db, survey_id, _creator_id(token, db))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _read(survey)


@router.post(
    "/{survey_id}/soumettre-validation",
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def submit_survey_for_validation(survey_id: str, db: Session = Depends(obtenir_session)) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être soumis à validation.")
    survey.statut = "SOUMIS_N1"
    survey.commentaire_correction = None
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.post(
    "/{survey_id}/demander-correction",
    dependencies=[
        Depends(RoleChecker(["admin", "superadmin"])),
        Depends(require_survey_manager_scope),
    ],
)
def request_survey_correction(
    survey_id: str,
    correction: SurveyCorrectionRequest,
    db: Session = Depends(obtenir_session),
) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce sondage n’est pas en attente de validation.")

    survey.statut = "CORRECTION_REQUISE"
    survey.commentaire_correction = correction.commentaire
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.post(
    "/{survey_id}/valider",
    dependencies=[
        Depends(RoleChecker(["admin", "superadmin"])),
        Depends(require_survey_manager_scope),
    ],
)
def validate_survey(survey_id: str, db: Session = Depends(obtenir_session)) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce sondage n’est pas en attente de validation.")
    survey.statut = "VALIDE_N1"
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.get("/publies", dependencies=[Depends(_require_survey_learner)])
def list_published_surveys(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    token: dict[str, Any] = Depends(decode_access_token),
) -> list[dict[str, Any]]:
    surveys = db.scalars(
        select(Survey).where(Survey.statut == "PUBLIE").order_by(Survey.mis_a_jour_le.desc())
    ).all()
    result = []
    for survey in surveys:
        if not user.actif or not _survey_available(survey) or not _survey_has_access(db, survey, user, token):
            continue
        completion = db.scalar(
            select(SurveyCompletion).where(
                SurveyCompletion.sondage_id == survey.id,
                SurveyCompletion.utilisateur_id == user.id,
            )
        )
        settings = survey.settings or {}
        completed = completion is not None
        can_respond = not completed or settings.get("oneResponsePerParticipant", True) is False
        result.append(
            {
                "id": survey.id,
                "title": survey.titre,
                "description": survey.description or "",
                "category": settings.get("category") or "",
                "responseMode": settings.get("responseMode", "ANONYMOUS"),
                "completed": completed,
                "canRespond": can_respond,
            }
        )
    return result


@router.get("/{survey_id}/questionnaire", dependencies=[Depends(_require_survey_learner)])
def get_survey_questionnaire(
    survey_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    token: dict[str, Any] = Depends(decode_access_token),
) -> dict[str, Any]:
    survey = db.get(Survey, survey_id)
    if (
        survey is None
        or not user.actif
        or not _survey_available(survey)
        or not _survey_has_access(db, survey, user, token)
    ):
        raise HTTPException(status_code=404, detail="Sondage introuvable.")

    completion = db.scalar(
        select(SurveyCompletion).where(
            SurveyCompletion.sondage_id == survey.id,
            SurveyCompletion.utilisateur_id == user.id,
        )
    )
    return {
        "survey": _participant_survey_data(survey),
        "completed": completion is not None,
        "answers": None,
    }


@router.post("/{survey_id}/responses", dependencies=[Depends(_require_survey_learner)])
def submit_survey_response(
    survey_id: str,
    payload: SurveyResponseSubmission,
    request: Request,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    token: dict[str, Any] = Depends(decode_access_token),
) -> dict[str, bool]:
    survey = db.get(Survey, survey_id)
    if (
        survey is None
        or not user.actif
        or not _survey_available(survey)
        or not _survey_has_access(db, survey, user, token)
    ):
        raise HTTPException(status_code=404, detail="Sondage introuvable.")

    groups = serialize_groups(survey)
    answers = _validate_response_answers(groups, payload.answers)
    settings = survey.settings or {}
    response_mode = settings.get("responseMode", "ANONYMOUS")
    completion = db.scalar(
        select(SurveyCompletion).where(
            SurveyCompletion.sondage_id == survey.id,
            SurveyCompletion.utilisateur_id == user.id,
        )
    )
    one_response = settings.get("oneResponsePerParticipant", True) is not False
    if completion and one_response:
        raise HTTPException(status_code=409, detail="Vous avez déjà répondu à ce sondage.")

    submitted_at = datetime.now(timezone.utc)
    started_at = payload.startedAt or submitted_at
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    else:
        started_at = started_at.astimezone(timezone.utc)
    if started_at > submitted_at:
        raise HTTPException(
            status_code=422,
            detail="La date de lancement ne peut pas être postérieure à la soumission.",
        )
    client_ip = request.client.host if request.client else None
    db.add(
        SurveyResponse(
            sondage_id=survey.id,
            utilisateur_id=user.id if response_mode == "IDENTIFIED" else None,
            reponses=answers,
            date_lancement=started_at,
            adresse_ip=client_ip,
            soumise_le=submitted_at,
        )
    )
    if completion is None:
        db.add(SurveyCompletion(sondage_id=survey.id, utilisateur_id=user.id))
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Vous avez déjà répondu à ce sondage.") from error
    return {"completed": True}


@router.get(
    "/{survey_id}/responses/completions",
    dependencies=[
        Depends(allow_assessment_reader),
        Depends(require_survey_manager_scope),
    ],
)
def list_survey_completions(
    survey_id: str,
    db: Session = Depends(obtenir_session),
) -> list[dict[str, Any]]:
    if db.get(Survey, survey_id) is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    rows = db.execute(
        select(SurveyCompletion, User)
        .join(User, User.id == SurveyCompletion.utilisateur_id)
        .where(SurveyCompletion.sondage_id == survey_id)
        .order_by(SurveyCompletion.completed_at.desc())
    ).all()
    return [
        {
            "userId": user.id,
            "name": f"{user.prenom or ''} {user.nom}".strip(),
            "matricule": user.matricule,
            "completedAt": completion.completed_at.isoformat(),
        }
        for completion, user in rows
    ]


@router.get(
    "/{survey_id}/responses/results",
    dependencies=[
        Depends(allow_assessment_reader),
        Depends(require_survey_manager_scope),
    ],
)
def get_survey_results(
    survey_id: str,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    responses = db.scalars(
        select(SurveyResponse).where(SurveyResponse.sondage_id == survey.id)
    ).all()
    questions = [
        question
        for group in serialize_groups(survey)
        for question in group.get("questions", [])
    ]
    free_text_types = {
        "SHORT_TEXT",
        "LONG_TEXT",
        "VERY_LONG_TEXT",
        "MULTIPLE_SHORT_TEXT",
        "MATRIX_TEXTS",
    }
    stats = []
    for question in questions:
        question_id = question["id"]
        counts: dict[str, int] = {}
        answered_count = 0
        labels = {
            item["id"]: item["label"]
            for item in question.get("options", [])
        }
        if question.get("allowOther") is True and question.get("type") in OTHER_OPTION_TYPES:
            labels[OTHER_OPTION_ID] = "Autre"
        labels.update(
            {
                item["id"]: item["label"]
                for item in question.get("matrixColumns", [])
            }
        )
        for response in responses:
            answer = response.reponses.get(question_id)
            if not _has_answer(answer):
                continue
            answered_count += 1
            if question.get("type") in free_text_types:
                continue
            values = answer if isinstance(answer, list) else (
                list(answer.values()) if isinstance(answer, dict) else [answer]
            )
            for value in values:
                if not _has_answer(value):
                    continue
                label = labels.get(value, str(value))
                counts[label] = counts.get(label, 0) + 1
        stats.append(
            {
                "questionId": question_id,
                "title": question.get("title", ""),
                "answeredCount": answered_count,
                "valueCounts": [
                    {"label": label, "count": count}
                    for label, count in sorted(counts.items())
                ],
            }
        )
    return {
        "responseMode": (survey.settings or {}).get("responseMode", "ANONYMOUS"),
        "responseCount": len(responses),
        "questions": stats,
    }


@router.get(
    "/{survey_id}/responses/export",
    dependencies=[
        Depends(allow_assessment_reader),
        Depends(require_survey_manager_scope),
    ],
)
def export_survey_responses(
    survey_id: str,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")

    response_mode = (survey.settings or {}).get("responseMode", "ANONYMOUS")
    identified = response_mode == "IDENTIFIED"
    questions = [
        question
        for group in serialize_groups(survey)
        for question in group.get("questions", [])
    ]
    rows = db.execute(
        select(SurveyResponse, User)
        .outerjoin(User, User.id == SurveyResponse.utilisateur_id)
        .where(SurveyResponse.sondage_id == survey.id)
        .order_by(SurveyResponse.soumise_le.desc())
    ).all()

    exported_responses = []
    for response, user in rows:
        started_at = response.date_lancement
        submitted_at = response.soumise_le
        if started_at and started_at.tzinfo is None:
            started_at = started_at.replace(tzinfo=timezone.utc)
        if submitted_at and submitted_at.tzinfo is None:
            submitted_at = submitted_at.replace(tzinfo=timezone.utc)
        duration_seconds = None
        if started_at and submitted_at:
            duration_seconds = max(0, int((submitted_at - started_at).total_seconds()))

        exported_responses.append(
            {
                "id": response.id,
                "startedAt": started_at.isoformat() if started_at else None,
                "submittedAt": submitted_at.isoformat() if submitted_at else None,
                "ipAddress": response.adresse_ip,
                "durationSeconds": duration_seconds,
                "matricule": user.matricule if identified and user else None,
                "name": f"{user.prenom or ''} {user.nom}".strip() if identified and user else None,
                "answers": {
                    question["id"]: _format_survey_export_answer(question, response.reponses)
                    for question in questions
                },
            }
        )

    return {
        "title": survey.titre,
        "responseMode": response_mode,
        "questions": [
            {"id": question["id"], "title": question.get("title", "")}
            for question in questions
        ],
        "responses": exported_responses,
    }


@router.get(
    "/{survey_id}/responses/identified",
    dependencies=[
        Depends(allow_assessment_reader),
        Depends(require_survey_manager_scope),
    ],
)
def list_identified_survey_responses(
    survey_id: str,
    db: Session = Depends(obtenir_session),
) -> list[dict[str, Any]]:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if (survey.settings or {}).get("responseMode") != "IDENTIFIED":
        raise HTTPException(
            status_code=403,
            detail="Les réponses individuelles ne sont pas accessibles pour un sondage anonyme.",
        )
    rows = db.execute(
        select(SurveyResponse, User)
        .join(User, User.id == SurveyResponse.utilisateur_id)
        .where(SurveyResponse.sondage_id == survey_id)
        .order_by(SurveyResponse.soumise_le.desc())
    ).all()
    return [
        {
            "userId": user.id,
            "name": f"{user.prenom or ''} {user.nom}".strip(),
            "matricule": user.matricule,
            "answers": response.reponses,
        }
        for response, user in rows
    ]


@router.delete(
    "/{survey_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(allow_manager), Depends(require_survey_manager_scope)],
)
def delete_survey(survey_id: str, db: Session = Depends(obtenir_session)) -> None:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être supprimés.")
    db.delete(survey)
    db.commit()


def _replace_survey_groups(db: Session, survey: Survey, draft: SurveyDraftCreate) -> None:
    try:
        replace_groups(db, survey, draft.groups, draft.questions)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


router.include_router(survey_structure_router)

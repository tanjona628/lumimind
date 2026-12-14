from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import RoleChecker, decode_access_token
from app.models.entities import Survey, User
from app.schemas.entities import (
    PublicationScheduleUpdate,
    SurveyDraftCreate,
    SurveyRead,
    SurveyCorrectionRequest,
)
from app.services.assessments.assessment_publication_service import (
    publish_survey_now,
    update_survey_schedule,
)
from app.routers.survey_structure import router as survey_structure_router
from app.services.assessments.survey_hierarchy_service import replace_groups, serialize_groups

router = APIRouter(prefix="/api/surveys", tags=["Sondages"])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_assessment_reader = RoleChecker(["manager", "admin", "superadmin"])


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
            ("allowResponseEditing", False),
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
        if question.showIfQuestionId:
            preceding_ids = {item.id for item in questions[: index - 1]}
            if question.showIfQuestionId not in preceding_ids or not question.showIfValue.strip():
                raise HTTPException(
                    status_code=422,
                    detail=f"La règle conditionnelle de la question {index} est invalide.",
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
def list_surveys(db: Session = Depends(obtenir_session)) -> list[SurveyRead]:
    surveys = db.scalars(select(Survey).order_by(Survey.mis_a_jour_le.desc())).all()
    return [_read(survey) for survey in surveys]


@router.get("/mes", dependencies=[Depends(allow_manager)])
def list_my_surveys(
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> list[SurveyRead]:
    surveys = db.scalars(
        select(Survey)
        .where(Survey.cree_par == _creator_id(token, db))
        .order_by(Survey.mis_a_jour_le.desc())
    ).all()
    return [_read(survey) for survey in surveys]


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_survey(
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> SurveyRead:
    draft = _parse_draft(payload)
    settings = {key: value for key, value in draft.settings.items() if key != "courseId"}
    title = str(settings["title"]).strip()
    survey = Survey(
        titre=title,
        description=str(settings.get("description") or ""),
        settings=settings,
        questions=[question.model_dump(mode="json") for question in draft.questions],
        statut="BROUILLON",
        cree_par=_creator_id(token, db),
    )
    db.add(survey)
    db.flush()
    _replace_survey_groups(db, survey, draft)
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.put("/{survey_id}", dependencies=[Depends(allow_manager)])
def update_survey(
    survey_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
) -> SurveyRead:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if survey.statut not in {"BROUILLON", "CORRECTION_REQUISE"}:
        raise HTTPException(status_code=409, detail="Seuls les brouillons ou sondages à corriger peuvent être modifiés.")
    draft = _parse_draft(payload)
    settings = {key: value for key, value in draft.settings.items() if key != "courseId"}
    survey.titre = str(draft.settings["title"]).strip()
    survey.description = str(settings.get("description") or "")
    survey.settings = settings
    _replace_survey_groups(db, survey, draft)
    survey.statut = "BROUILLON"
    db.commit()
    db.refresh(survey)
    return _read(survey)


@router.put("/{survey_id}/planification", dependencies=[Depends(allow_manager)])
def schedule_survey_publication(
    survey_id: str,
    schedule: PublicationScheduleUpdate,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
) -> SurveyRead:
    try:
        survey = update_survey_schedule(db, survey_id, _creator_id(token, db), schedule)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _read(survey)


@router.post("/{survey_id}/publier", dependencies=[Depends(allow_manager)])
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


@router.post("/{survey_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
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
    dependencies=[Depends(RoleChecker(["admin", "superadmin"]))],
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


@router.post("/{survey_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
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


@router.delete("/{survey_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(allow_manager)])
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

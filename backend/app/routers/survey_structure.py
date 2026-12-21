from __future__ import annotations

from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import RoleChecker
from app.models.entities import Survey, SurveyGroup, SurveyQuestion
from app.schemas.entities import (
    AssessmentQuestion,
    SurveyGroupCreate,
    SurveyGroupOrderUpdate,
    SurveyGroupRead,
    SurveyGroupUpdate,
    SurveyQuestionOrderUpdate,
)
from app.routers.survey_permissions import require_survey_manager_scope
from app.services.assessments.survey_hierarchy_service import (
    clone_group,
    duplicate_question_content,
    materialize_legacy_groups,
    question_for_group,
    serialize_groups,
    sync_legacy_questions,
)

router = APIRouter(dependencies=[Depends(require_survey_manager_scope)])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_reader = RoleChecker(["manager", "admin", "superadmin"])


@router.get(
    "/{survey_id}/groups",
    response_model=list[SurveyGroupRead],
    dependencies=[Depends(allow_reader)],
)
def list_survey_groups(
    survey_id: str,
    db: Session = Depends(obtenir_session),
) -> list[dict[str, Any]]:
    survey = _survey_or_404(db, survey_id)
    return serialize_groups(survey)


@router.post(
    "/{survey_id}/groups",
    response_model=SurveyGroupRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager)],
)
def create_survey_group(
    survey_id: str,
    payload: SurveyGroupCreate,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    group = SurveyGroup(
        id=str(uuid4()),
        sondage_id=survey.id,
        titre=payload.titre.strip(),
        description=payload.description.strip(),
        ordre=len(survey.groups),
    )
    survey.groups.append(group)
    _persist(db, survey)
    return _group_read(group)


@router.put(
    "/{survey_id}/groups/order",
    response_model=list[SurveyGroupRead],
    dependencies=[Depends(allow_manager)],
)
def reorder_survey_groups(
    survey_id: str,
    payload: SurveyGroupOrderUpdate,
    db: Session = Depends(obtenir_session),
) -> list[dict[str, Any]]:
    survey = _editable_survey(db, survey_id)
    groups = sorted(survey.groups, key=lambda group: group.ordre)
    _validate_exact_order(payload.group_ids, [group.id for group in groups], "sections")
    _assign_order(db, groups, payload.group_ids)
    _persist(db, survey)
    return serialize_groups(survey)


@router.put(
    "/{survey_id}/groups/{group_id}",
    response_model=SurveyGroupRead,
    dependencies=[Depends(allow_manager)],
)
def update_survey_group(
    survey_id: str,
    group_id: str,
    payload: SurveyGroupUpdate,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    group.titre = payload.titre.strip()
    group.description = payload.description.strip()
    _persist(db, survey)
    return _group_read(group)


@router.delete(
    "/{survey_id}/groups/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(allow_manager)],
)
def delete_survey_group(
    survey_id: str,
    group_id: str,
    db: Session = Depends(obtenir_session),
) -> None:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    survey.groups.remove(group)
    _assign_order(
        db,
        survey.groups,
        [item.id for item in sorted(survey.groups, key=lambda item: item.ordre)],
    )
    _persist(db, survey)


@router.post(
    "/{survey_id}/groups/{group_id}/dupliquer",
    response_model=SurveyGroupRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager)],
)
def duplicate_survey_group(
    survey_id: str,
    group_id: str,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    source = _group_or_404(survey, group_id)
    clone = clone_group(source)
    reserved_ids: set[str] = set()
    for question in clone["questions"]:
        question["id"] = _next_question_id(survey, reserved_ids)
        reserved_ids.add(question["id"])
    group = SurveyGroup(
        id=clone["id"],
        sondage_id=survey.id,
        titre=clone["titre"],
        description=clone["description"],
        ordre=source.ordre + 1,
        questions=[
            SurveyQuestion(
                question_id=question["id"],
                contenu=question,
                ordre=index,
            )
            for index, question in enumerate(clone["questions"])
        ],
    )
    survey.groups.append(group)
    _assign_order(
        db,
        survey.groups,
        [item.id for item in sorted(survey.groups, key=lambda item: item.ordre)],
    )
    _persist(db, survey)
    return _group_read(group)


@router.post(
    "/{survey_id}/groups/{group_id}/questions",
    response_model=dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager)],
)
def create_survey_question(
    survey_id: str,
    group_id: str,
    payload: AssessmentQuestion,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    _ensure_question_id_available(survey, payload.id)
    question = SurveyQuestion(
        id=str(uuid4()),
        groupe_id=group.id,
        question_id=payload.id,
        contenu=payload.model_dump(mode="json"),
        ordre=len(group.questions),
    )
    group.questions.append(question)
    _persist(db, survey)
    return question.contenu


@router.put(
    "/{survey_id}/groups/{group_id}/questions/order",
    response_model=list[dict[str, Any]],
    dependencies=[Depends(allow_manager)],
)
def reorder_survey_questions(
    survey_id: str,
    group_id: str,
    payload: SurveyQuestionOrderUpdate,
    db: Session = Depends(obtenir_session),
) -> list[dict[str, Any]]:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    questions = sorted(group.questions, key=lambda question: question.ordre)
    _validate_exact_order(
        payload.question_ids,
        [question.question_id for question in questions],
        "questions",
    )
    _assign_order(db, questions, payload.question_ids, key=lambda question: question.question_id)
    _persist(db, survey)
    return [question.contenu for question in sorted(group.questions, key=lambda item: item.ordre)]


@router.put(
    "/{survey_id}/groups/{group_id}/questions/{question_id}",
    response_model=dict[str, Any],
    dependencies=[Depends(allow_manager)],
)
def update_survey_question(
    survey_id: str,
    group_id: str,
    question_id: str,
    payload: AssessmentQuestion,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    question = question_for_group(group, question_id)
    if question is None:
        raise HTTPException(status_code=404, detail="Question introuvable.")
    if payload.id != question_id:
        raise HTTPException(status_code=422, detail="L’identifiant de la question ne peut pas être modifié.")
    question.contenu = payload.model_dump(mode="json")
    _persist(db, survey)
    return question.contenu


@router.delete(
    "/{survey_id}/groups/{group_id}/questions/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(allow_manager)],
)
def delete_survey_question(
    survey_id: str,
    group_id: str,
    question_id: str,
    db: Session = Depends(obtenir_session),
) -> None:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    question = question_for_group(group, question_id)
    if question is None:
        raise HTTPException(status_code=404, detail="Question introuvable.")
    group.questions.remove(question)
    ordered = sorted(group.questions, key=lambda item: item.ordre)
    _assign_order(
        db,
        ordered,
        [item.question_id for item in ordered],
        key=lambda item: item.question_id,
    )
    _persist(db, survey)


@router.post(
    "/{survey_id}/groups/{group_id}/questions/{question_id}/dupliquer",
    response_model=dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager)],
)
def duplicate_survey_question(
    survey_id: str,
    group_id: str,
    question_id: str,
    db: Session = Depends(obtenir_session),
) -> dict[str, Any]:
    survey = _editable_survey(db, survey_id)
    group = _group_or_404(survey, group_id)
    source = question_for_group(group, question_id)
    if source is None:
        raise HTTPException(status_code=404, detail="Question introuvable.")
    content = duplicate_question_content(source.contenu)
    content["id"] = _next_question_id(survey)
    duplicate = SurveyQuestion(
        id=str(uuid4()),
        groupe_id=group.id,
        question_id=content["id"],
        contenu=content,
        ordre=source.ordre + 1,
    )
    group.questions.append(duplicate)
    _assign_order(
        db,
        group.questions,
        [question.question_id for question in sorted(group.questions, key=lambda item: item.ordre)],
        key=lambda question: question.question_id,
    )
    _persist(db, survey)
    return content


def _survey_or_404(db: Session, survey_id: str) -> Survey:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    return survey


def _editable_survey(db: Session, survey_id: str) -> Survey:
    survey = _survey_or_404(db, survey_id)
    if survey.statut not in {"BROUILLON", "CORRECTION_REQUISE"}:
        raise HTTPException(status_code=409, detail="Ce sondage ne peut plus être modifié.")
    materialize_legacy_groups(db, survey)
    return survey


def _group_or_404(survey: Survey, group_id: str) -> SurveyGroup:
    group = next((item for item in survey.groups if item.id == group_id), None)
    if group is None:
        raise HTTPException(status_code=404, detail="Section introuvable.")
    return group


def _group_read(group: SurveyGroup) -> dict[str, Any]:
    return {
        "id": group.id,
        "titre": group.titre,
        "description": group.description,
        "ordre": group.ordre,
        "questions": [
            question.contenu
            for question in sorted(group.questions, key=lambda item: item.ordre)
        ],
    }


def _ensure_question_id_available(survey: Survey, question_id: str) -> None:
    if any(
        question.question_id == question_id
        for group in survey.groups
        for question in group.questions
    ):
        raise HTTPException(status_code=409, detail="Cet identifiant de question existe déjà dans le sondage.")


def _next_question_id(survey: Survey, reserved_ids: set[str] | None = None) -> str:
    used_ids = {
        question.question_id
        for group in survey.groups
        for question in group.questions
    }
    used_ids.update(reserved_ids or set())
    sequence = max(
        (
            int(question_id[1:])
            for question_id in used_ids
            if len(question_id) > 1 and question_id[0].upper() == "Q" and question_id[1:].isdigit()
        ),
        default=0,
    ) + 1
    question_id = f"Q{sequence:04d}"
    while question_id in used_ids:
        sequence += 1
        question_id = f"Q{sequence:04d}"
    return question_id


def _validate_exact_order(
    requested_ids: list[str],
    existing_ids: list[str],
    resource_label: str,
) -> None:
    if len(requested_ids) != len(set(requested_ids)) or set(requested_ids) != set(existing_ids):
        raise HTTPException(
            status_code=422,
            detail=f"L’ordre des {resource_label} doit contenir exactement les éléments existants.",
        )


def _assign_order(
    db: Session,
    items: list[Any],
    ordered_ids: list[str],
    key=lambda item: item.id,
) -> None:
    by_id = {key(item): item for item in items}
    offset = max((item.ordre for item in items), default=-1) + len(items) + 1
    for index, item in enumerate(items):
        item.ordre = offset + index
    db.flush()
    for index, item_id in enumerate(ordered_ids):
        by_id[item_id].ordre = index


def _persist(db: Session, survey: Survey) -> None:
    sync_legacy_questions(survey)
    db.commit()
    db.refresh(survey)

from __future__ import annotations

from copy import deepcopy
from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session

from app.models.entities import Survey, SurveyGroup, SurveyQuestion


def serialize_groups(survey: Survey) -> list[dict[str, Any]]:
    groups = sorted(survey.groups, key=lambda group: group.ordre)
    if not groups:
        return [
            {
                "id": f"legacy-{survey.id}",
                "titre": "Section 1",
                "description": "",
                "ordre": 0,
                "questions": deepcopy(survey.questions or []),
            }
        ]
    return [
        {
            "id": group.id,
            "titre": group.titre,
            "description": group.description,
            "ordre": group.ordre,
            "visibleIf": deepcopy(group.visible_if),
            "questions": [
                deepcopy(question.contenu)
                for question in sorted(group.questions, key=lambda item: item.ordre)
            ],
        }
        for group in groups
    ]


def replace_groups(
    db: Session,
    survey: Survey,
    groups: list[Any],
    legacy_questions: list[Any],
) -> list[dict[str, Any]]:
    group_values = [_dump(group) for group in groups]
    if not group_values:
        group_values = [
            {
                "id": str(uuid4()),
                "titre": "Section 1",
                "description": "",
                "questions": [_dump(question) for question in legacy_questions],
            }
        ]

    group_ids = [str(group.get("id") or "") for group in group_values]
    if any(not group_id for group_id in group_ids) or len(group_ids) != len(set(group_ids)):
        raise ValueError("Chaque section doit avoir un identifiant unique.")

    question_ids: set[str] = set()
    normalized_groups: list[dict[str, Any]] = []
    for group_index, group in enumerate(group_values):
        title = str(group.get("titre") or "").strip()
        if not title:
            raise ValueError("Chaque section doit avoir un titre.")
        normalized_questions = []
        for question in group.get("questions") or []:
            content = _dump(question)
            question_id = str(content.get("id") or "").strip()
            if not question_id or question_id in question_ids:
                raise ValueError("Chaque question doit avoir un identifiant unique.")
            question_ids.add(question_id)
            content["id"] = question_id
            normalized_questions.append(content)
        normalized_groups.append(
            {
                "id": group_ids[group_index],
                "titre": title,
                "description": str(group.get("description") or ""),
                "ordre": group_index,
                "visibleIf": deepcopy(group.get("visibleIf")),
                "questions": normalized_questions,
            }
        )

    survey.groups.clear()
    db.flush()
    survey.groups.extend(
        SurveyGroup(
            id=group["id"],
            sondage_id=survey.id,
            titre=group["titre"],
            description=group["description"],
            visible_if=group["visibleIf"],
            ordre=group["ordre"],
            questions=[
                SurveyQuestion(
                    question_id=question["id"],
                    contenu=question,
                    ordre=question_index,
                )
                for question_index, question in enumerate(group["questions"])
            ],
        )
        for group in normalized_groups
    )
    sync_legacy_questions(survey)
    db.flush()
    return serialize_groups(survey)


def materialize_legacy_groups(db: Session, survey: Survey) -> None:
    if survey.groups:
        return
    replace_groups(
        db,
        survey,
        [
            {
                "id": f"legacy-{survey.id}",
                "titre": "Section 1",
                "description": "",
                "questions": survey.questions or [],
            }
        ],
        survey.questions or [],
    )


def sync_legacy_questions(survey: Survey) -> None:
    survey.questions = [
        deepcopy(question.contenu)
        for group in sorted(survey.groups, key=lambda item: item.ordre)
        for question in sorted(group.questions, key=lambda item: item.ordre)
    ]


def question_for_group(
    group: SurveyGroup,
    question_id: str,
) -> SurveyQuestion | None:
    return next(
        (question for question in group.questions if question.question_id == question_id),
        None,
    )


def duplicate_question_content(question: dict[str, Any]) -> dict[str, Any]:
    duplicate = deepcopy(question)
    duplicate["id"] = str(uuid4())

    duplicate["options"] = duplicate.get("options") or []
    duplicate["matrixRows"] = duplicate.get("matrixRows") or []
    duplicate["matrixColumns"] = duplicate.get("matrixColumns") or []
    duplicate["formFields"] = duplicate.get("formFields") or []
    option_ids = _remap_ids(duplicate["options"])
    row_ids = _remap_ids(duplicate["matrixRows"])
    column_ids = _remap_ids(duplicate["matrixColumns"])
    _remap_ids(duplicate["formFields"])
    duplicate["correctOptionIds"] = [
        option_ids.get(option_id, option_id)
        for option_id in duplicate.get("correctOptionIds", [])
    ]
    duplicate["correctMatrix"] = {
        row_ids.get(row_id, row_id): column_ids.get(column_id, column_id)
        for row_id, column_id in (duplicate.get("correctMatrix") or {}).items()
    }
    return duplicate


def clone_group(group: SurveyGroup) -> dict[str, Any]:
    return {
        "id": str(uuid4()),
        "titre": f"{group.titre} (copie)",
        "description": group.description,
        "ordre": group.ordre + 1,
        "visibleIf": deepcopy(group.visible_if),
        "questions": [
            duplicate_question_content(question.contenu)
            for question in sorted(group.questions, key=lambda item: item.ordre)
        ],
    }


def _remap_ids(items: list[dict[str, Any]]) -> dict[str, str]:
    mapping = {}
    for item in items:
        old_id = item.get("id")
        new_id = str(uuid4())
        item["id"] = new_id
        if old_id:
            mapping[str(old_id)] = new_id
    return mapping


def _dump(value: Any) -> dict[str, Any]:
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    if isinstance(value, dict):
        return deepcopy(value)
    raise TypeError("Une section ou question de sondage doit être un objet valide.")

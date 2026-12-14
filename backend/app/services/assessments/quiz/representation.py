from __future__ import annotations

from typing import Any

from app.config import settings

from app.models.entities import Quiz

from app.schemas.entities import QuizRead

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

TYPE_LEGACY = {
    "SINGLE_CHOICE": "QCM",
    "MULTIPLE_CHOICE": "QCM",
    "TRUE_FALSE": "VRAI_FAUX",
    "FILL_IN_THE_BLANK": "REPONSE_COURTE",
    "SHORT_TEXT": "REPONSE_COURTE",
}

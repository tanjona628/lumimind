import pytest
from fastapi import HTTPException

from app.routers.surveys import OTHER_OPTION_ID, _validate_response_answers


def test_accepts_other_text_for_single_and_multiple_choice_questions():
    groups = [
        {
            "id": "group-1",
            "questions": [
                {
                    "id": "single",
                    "type": "SINGLE_CHOICE",
                    "allowOther": True,
                    "options": [{"id": "yes", "label": "Oui"}],
                },
                {
                    "id": "multiple",
                    "type": "MULTIPLE_CHOICE",
                    "allowOther": True,
                    "options": [{"id": "bus", "label": "Bus"}],
                },
            ],
        }
    ]
    answers = {
        "single": OTHER_OPTION_ID,
        "single::other": "Pirogue",
        "multiple": ["bus", OTHER_OPTION_ID],
        "multiple::other": "Vélo",
    }

    assert _validate_response_answers(groups, answers) == answers


def test_requires_other_text_and_rejects_text_without_an_other_selection():
    groups = [
        {
            "id": "group-1",
            "questions": [
                {
                    "id": "question-1",
                    "type": "SINGLE_CHOICE",
                    "allowOther": True,
                    "options": [{"id": "yes", "label": "Oui"}],
                }
            ],
        }
    ]

    with pytest.raises(HTTPException, match="préciser votre réponse"):
        _validate_response_answers(groups, {"question-1": OTHER_OPTION_ID})
    with pytest.raises(HTTPException, match="associée à ce choix"):
        _validate_response_answers(
            groups,
            {"question-1": "yes", "question-1::other": "Pirogue"},
        )

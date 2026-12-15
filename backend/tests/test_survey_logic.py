from app.services.assessments.survey_logic import (
    evaluate_condition,
    validate_condition,
    visible_survey_items,
)


def test_survey_conditions_combine_nested_and_or_rules():
    condition = {
        "logic": "OR",
        "rules": [
            {
                "logic": "AND",
                "rules": [
                    {"source": "age", "op": ">=", "value": 18},
                    {"source": "consent", "op": "==", "value": "yes"},
                ],
            },
            {"logic": "AND", "rules": [{"source": "consent", "op": "==", "value": "guardian"}]},
        ],
    }

    assert evaluate_condition(condition, {"age": 20, "consent": "yes"})
    assert evaluate_condition(condition, {"age": 12, "consent": "guardian"})
    assert not evaluate_condition(condition, {"age": 20, "consent": "no"})


def test_hidden_questions_are_treated_as_unanswered_and_removed():
    groups = [
        {
            "id": "first",
            "questions": [
                {"id": "source", "options": []},
                {
                    "id": "dependent",
                    "visibleIf": {
                        "logic": "AND",
                        "rules": [{"source": "source", "op": "==", "value": "show"}],
                    },
                },
            ],
        },
        {
            "id": "second",
            "visibleIf": {
                "logic": "AND",
                "rules": [{"source": "source", "op": "==", "value": "show"}],
            },
            "questions": [{"id": "cascade"}],
        },
    ]

    visible_groups, visible_questions, visible_answers = visible_survey_items(
        groups,
        {"source": "hide", "dependent": "stale", "cascade": "stale"},
    )

    assert visible_groups == {"first"}
    assert visible_questions == {"source"}
    assert visible_answers == {"source": "hide"}


def test_legacy_conditions_continue_matching_choice_labels():
    groups = [
        {
            "id": "main",
            "questions": [
                {
                    "id": "source",
                    "options": [{"id": "yes-id", "label": "Oui"}],
                },
                {
                    "id": "follow-up",
                    "showIfQuestionId": "source",
                    "showIfValue": "Oui",
                },
            ],
        }
    ]

    _, visible_questions, _ = visible_survey_items(groups, {"source": "yes-id"})

    assert visible_questions == {"source", "follow-up"}


def test_condition_validation_requires_preceding_sources_and_safe_regex():
    condition = {
        "logic": "AND",
        "rules": [{"source": "later", "op": "==", "value": "yes"}],
    }
    unsafe_regex = {
        "logic": "AND",
        "rules": [{"source": "previous", "op": "regex", "value": "(a+)+$"}],
    }

    assert validate_condition(condition, {"previous"}) is not None
    assert validate_condition(unsafe_regex, {"previous"}) is not None
    assert validate_condition(
        {"logic": "AND", "rules": [{"source": "previous", "op": "regex", "value": r"^\d{5}$"}]},
        {"previous"},
    ) is None


def test_unanswered_inequality_and_multi_select_operators():
    assert not evaluate_condition(
        {"logic": "AND", "rules": [{"source": "q", "op": "!=", "value": "no"}]},
        {},
    )
    assert evaluate_condition(
        {"logic": "AND", "rules": [{"source": "q", "op": "includes", "value": "yes"}]},
        {"q": ["yes", "other"]},
    )

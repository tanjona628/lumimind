from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
import httpx
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.main import app
from app.models.entities import (
    Course,
    CourseAssignment,
    CourseModule,
    Fonction,
    LigneProduction,
    Plan,
    Processus,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizAttemptSession,
    User,
    UserRoleAssignment,
)
from app.routers import quizzes as quizzes_router
from app.routers import surveys as surveys_router
from app.services.assessments.quiz import generation as quiz_generation
from app.services.assessments.quiz import image_storage as quiz_image_storage
from app.services.storage import object_storage
from app.services.assessments.quiz.generation_context import (
    MAX_QUIZ_CONTEXT_CHARACTERS,
    build_module_quiz_context,
)
from app.services.assessments.quiz.attempt import finaliser_tentatives_quiz_expirees
from app.services.assessments.quiz.publication import publish_due_quizzes


def test_quiz_acceptance_threshold_is_an_absolute_score():
    payload = _quiz_payload()
    settings = {**payload["settings"], "maxScore": 20, "passingScore": 12.5}

    quizzes_router._validate_quiz_settings(settings, payload["questions"])

    with pytest.raises(HTTPException) as error:
        quizzes_router._validate_quiz_settings(
            {**settings, "passingScore": 20.01},
            payload["questions"],
        )
    assert error.value.status_code == 422
    assert "note seuil accepté" in error.value.detail.lower()


@pytest.fixture
def assessment_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_sessions() as session:
        session.add(
            User(
                id="test-manager",
                keycloak_subject="test-subject",
                nom="Manager",
                email="manager@example.test",
                matricule="test-manager",
            )
        )
        session.add(
            User(
                id="test-learner",
                keycloak_subject="test-learner-subject",
                nom="Learner",
                email="learner@example.test",
                matricule="test-matricule",
            )
        )
        session.add(
            Processus(
                id="test-processus",
                source_gpao_id="test-gpao-processus",
                code="TEST",
                libelle="Test",
            )
        )
        session.add(
            Processus(
                id="test-processus-production",
                source_gpao_id="test-gpao-production",
                code="PROD",
                libelle="Production",
            )
        )
        session.add_all(
            [
                LigneProduction(
                    id="test-ligne",
                    processus_id="test-processus",
                    source_gpao_id="test-gpao-ligne",
                    code="L1",
                    libelle="Ligne test",
                ),
                LigneProduction(
                    id="test-production-line",
                    processus_id="test-processus-production",
                    source_gpao_id="test-gpao-production-line",
                    code="PROD-1",
                    libelle="Ligne Production autorisée",
                ),
                LigneProduction(
                    id="test-production-line-other",
                    processus_id="test-processus-production",
                    source_gpao_id="test-gpao-production-line-other",
                    code="PROD-2",
                    libelle="Autre ligne Production",
                ),
            ]
        )
        session.add_all(
            [
                UserRoleAssignment(
                    matricule="test-manager",
                    role_code="manager",
                    processus_id="test-processus",
                ),
                UserRoleAssignment(
                    matricule="test-manager",
                    role_code="manager",
                    processus_id="test-processus-production",
                    ligne_id="test-production-line",
                ),
            ]
        )
        session.add(
            Plan(
                id="test-plan",
                ligne_id="test-ligne",
                source_gpao_id="test-gpao-plan",
                code="P1",
                libelle="Plan test",
            )
        )
        session.add(
            Plan(
                id="test-production-plan",
                ligne_id="test-production-line-other",
                source_gpao_id="test-gpao-production-plan",
                code="PROD-P1",
                libelle="Plan autre ligne",
            )
        )
        session.add(
            Fonction(
                id="test-fonction",
                plan_id="test-plan",
                source_gpao_id="test-gpao-fonction",
                code="F1",
                libelle="Fonction test",
            )
        )
        session.add(
            Fonction(
                id="test-production-function",
                plan_id="test-production-plan",
                source_gpao_id="test-gpao-production-function",
                code="PROD-F1",
                libelle="Fonction autre ligne",
            )
        )
        session.commit()

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    token = _roles("manager")
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token
    app.dependency_overrides[obtenir_session] = test_session
    app.dependency_overrides[obtenir_session_gpao_optionnelle] = lambda: None
    monkeypatch.setattr(
        quizzes_router,
        "_resolve_quiz_assignments",
        lambda settings, gpao, reference: [
            {"id": "test-matricule", "matricule": "test-matricule", "nom": "Learner"}
        ],
    )
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _roles(*roles: str) -> dict:
    return {
        "sub": "test-subject",
        "resource_access": {settings.keycloak_client_id: {"roles": list(roles)}},
    }


def _quiz_payload() -> dict:
    return {
        "schemaVersion": "1.0",
        "standard": "LUMIMIND_ASSESSMENT_V1",
        "kind": "QUIZ",
        "settings": {
            "title": "Sécurité machine — vérification des acquis",
            "description": "Consignation avant intervention.",
            "documentId": "ged-document-outside-sql",
            "courseId": "",
            "language": "fr",
            "difficulty": "INTERMEDIAIRE",
            "durationMinutes": 10,
            "attemptsAllowed": 2,
            "passingGrade": 80,
            "gradingMethod": "HIGHEST",
            "scoreMode": "RANDOM",
            "shuffleQuestions": True,
            "shuffleAnswers": True,
            "oneQuestionPerPage": False,
            "showFeedback": True,
            "availableFrom": "",
            "availableUntil": "",
        },
        "questions": [
            {
                "id": "q-1",
                "type": "SINGLE_CHOICE",
                "title": "Quelle est la première étape ?",
                "description": "",
                "required": True,
                "points": 1,
                "options": [
                    {"id": "o-1", "label": "Consigner les énergies", "score": 1},
                    {"id": "o-2", "label": "Retirer le carter", "score": 0},
                ],
                "matrixRows": [],
                "matrixColumns": [],
                "correctOptionIds": ["o-1"],
                "correctAnswer": "",
                "feedbackCorrect": "Exact.",
                "feedbackIncorrect": "Revoyez la procédure.",
                "showIfQuestionId": "",
                "showIfValue": "",
            }
        ],
    }


def _start_timed_attempt(client: TestClient, quiz_id: str) -> dict:
    response = client.post(f"/api/quizzes/{quiz_id}/tentatives/demarrer")
    assert response.status_code == 200
    return response.json()


def _survey_payload() -> dict:
    return {
        "schemaVersion": "1.0",
        "standard": "LUMIMIND_ASSESSMENT_V1",
        "kind": "SURVEY",
        "settings": {
            "title": "Retour formation sécurité",
            "description": "Questionnaire anonyme.",
            "category": "Formation",
            "courseId": "",
            "language": "fr",
            "access": "LINK",
            "responseMode": "ANONYMOUS",
            "oneResponsePerParticipant": True,
            "allowSurveyEditingAfterPublication": False,
            "randomizeQuestions": False,
            "showProgressBar": True,
            "responseLimit": 100,
            "availableFrom": "",
            "availableUntil": "",
            "welcomeMessage": "Merci de participer.",
            "completionMessage": "Merci pour votre retour.",
            "managerCreation": {
                "classification": {
                    "processusId": "test-gpao-processus",
                    "ligneId": "",
                    "planId": "",
                    "fonctionId": "",
                    "libelles": {
                        "processus": "Formation",
                        "ligne": "",
                        "plan": "",
                        "fonction": "",
                    },
                }
            },
        },
        "questions": [
            {
                "id": "s-q-1",
                "type": "MATRIX",
                "title": "Évaluez chaque partie de la session.",
                "description": "",
                "required": True,
                "points": 0,
                "options": [],
                "matrixRows": [
                    {"id": "row-1", "label": "Contenu"},
                    {"id": "row-2", "label": "Exercices"},
                ],
                "matrixColumns": [
                    {"id": "col-1", "label": "À améliorer"},
                    {"id": "col-2", "label": "Satisfaisant"},
                    {"id": "col-3", "label": "Très satisfaisant"},
                ],
                "correctOptionIds": [],
                "correctAnswer": "",
                "feedbackCorrect": "",
                "feedbackIncorrect": "",
                "showIfQuestionId": "",
                "showIfValue": "",
            }
        ],
    }


def _test_payload() -> dict:
    return {
        "titre": "Test de raisonnement",
        "description": "Évaluation cognitive de base.",
        "type_test": "COGNITIF",
        "duree_minutes": 25,
        "processus_id": "test-gpao-processus",
        "ligne_id": "test-gpao-ligne",
        "plan_id": "test-gpao-plan",
        "fonction_id": "test-gpao-fonction",
        "questions": [
            {
                "id": "q-1",
                "type": "SINGLE_CHOICE",
                "title": "Combien font 2 + 2 ?",
                "options": [
                    {"id": "a", "label": "3"},
                    {"id": "b", "label": "4"},
                ],
                "correctOptionIds": ["b"],
            }
        ],
    }


def test_manager_persists_full_quiz_contract_and_learner_cannot_read_answer_key(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    payload = _quiz_payload()
    payload["settings"]["questionBank"] = True
    response = assessment_client.post("/api/quizzes", json=payload)

    assert response.status_code == 201
    quiz = response.json()
    assert quiz["settings"]["attemptsAllowed"] == 2
    assert "document_id" not in quiz
    assert "documentId" not in quiz["settings"]
    assert quiz["questions"][0]["correctOptionIds"] == ["o-1"]

    updated_payload = _quiz_payload()
    updated_payload["settings"]["questionBank"] = True
    updated_payload["settings"]["title"] = "Consignation — version mise à jour"
    updated = assessment_client.put(f"/api/quizzes/{quiz['id']}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["titre"] == "Consignation — version mise à jour"
    assert "document_id" not in updated.json()
    assert "documentId" not in updated.json()["settings"]
    quiz = updated.json()

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("apprenant")
    draft_response = assessment_client.get(f"/api/quizzes/{quiz['id']}")
    assert draft_response.status_code == 404

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    submitted = assessment_client.post(f"/api/quizzes/{quiz['id']}/soumettre-validation")
    assert submitted.status_code == 200
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    publish_response = assessment_client.post(f"/api/quizzes/{quiz['id']}/valider")
    assert publish_response.status_code == 200
    assert publish_response.json()["statut"] == "VALIDE_N1"
    publish_response = assessment_client.post(f"/api/quizzes/{quiz['id']}/publier")
    assert publish_response.status_code == 200
    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    learner_response = assessment_client.get(f"/api/quizzes/{quiz['id']}")

    assert learner_response.status_code == 200
    learner_question = learner_response.json()["questions"][0]
    assert "correctOptionIds" not in learner_question
    assert "correctAnswer" not in learner_question
    assert "feedbackCorrect" not in learner_question
    assert all("score" not in option for option in learner_question["options"])


def test_new_quiz_is_approved_automatically(assessment_client: TestClient):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())

    assert created.status_code == 201
    assert created.json()["statut"] == "VALIDE_N1"
    submitted = assessment_client.post(
        f"/api/quizzes/{created.json()['id']}/soumettre-validation"
    )
    assert submitted.status_code == 409


def test_manager_creates_approved_quiz_without_recipients(
    assessment_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(
        quizzes_router,
        "_resolve_quiz_assignments",
        lambda settings, gpao, reference: [],
    )
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201
    assert created.json()["settings"]["assignedUserIds"] == []


def test_global_content_export_is_admin_only_and_includes_course_quizzes(
    assessment_client: TestClient,
):
    denied = assessment_client.get("/api/admin/export/contenus")
    assert denied.status_code == 403

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    course = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours exporté"},
    )
    assert course.status_code == 201, course.text
    payload = _quiz_payload()
    payload["settings"]["courseId"] = course.json()["id"]
    quiz = assessment_client.post("/api/quizzes", json=payload)
    assert quiz.status_code == 201, quiz.text

    response = assessment_client.get("/api/admin/export/contenus")

    assert response.status_code == 200, response.text
    assert response.json() == [
        {
            "course_name": "Cours exporté",
            "quiz_name": payload["settings"]["title"],
            "process": "Test",
            "created_at": response.json()[0]["created_at"],
            "author": "Manager",
            "question_count": 1,
            "learner_count": 0,
            "max_grade": 20,
            "min_grade": "",
            "average_grade": "",
            "max_learner_grade": "",
        }
    ]


def test_manager_cannot_create_quiz_for_course_on_another_line(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    course = assessment_client.post(
        "/api/courses",
        json={
            "titre": "Cours sur une autre ligne",
            "processus_id": "test-processus-production",
            "ligne_id": "test-production-line-other",
            "plan_id": "test-production-plan",
            "fonction_id": "test-production-function",
        },
    )
    assert course.status_code == 201, course.text

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    payload = _quiz_payload()
    payload["settings"]["courseId"] = course.json()["id"]
    response = assessment_client.post("/api/quizzes", json=payload)

    assert response.status_code == 403
    assert "autorisé" in response.json()["detail"]


def test_manager_can_take_a_published_quiz_only_when_assigned(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201, created.text
    quiz_id = created.json()["id"]
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200, published.text

    denied = assessment_client.post(f"/api/quizzes/{quiz_id}/tentatives/demarrer")

    assert denied.status_code == 404


def test_quiz_accepts_fill_in_the_blank_with_expected_answer(assessment_client: TestClient):
    payload = _quiz_payload()
    question = payload["questions"][0]
    question["type"] = "FILL_IN_THE_BLANK"
    question["title"] = "La capitale de la France est ____."
    question["options"] = []
    question["correctOptionIds"] = []
    question["correctAnswer"] = ""

    missing_answer = assessment_client.post("/api/quizzes", json=payload)

    assert missing_answer.status_code == 422

    question["correctAnswer"] = "Paris"
    created = assessment_client.post("/api/quizzes", json=payload)

    assert created.status_code == 201
    assert created.json()["questions"][0]["type"] == "FILL_IN_THE_BLANK"
    assert created.json()["questions"][0]["correctAnswer"] == "Paris"


def test_multiple_choice_requires_at_least_two_correct_options(assessment_client: TestClient):
    payload = _quiz_payload()
    question = payload["questions"][0]
    question["type"] = "MULTIPLE_CHOICE"
    question["correctOptionIds"] = ["o-1"]

    missing_second_answer = assessment_client.post("/api/quizzes", json=payload)

    assert missing_second_answer.status_code == 422
    assert "au moins deux réponses correctes" in missing_second_answer.json()["detail"]

    question["correctOptionIds"] = ["o-1", "o-2"]
    created = assessment_client.post("/api/quizzes", json=payload)

    assert created.status_code == 201


def test_visual_identification_requires_images_and_exactly_one_correct_answer():
    payload = _quiz_payload()
    question = payload["questions"][0]
    question["type"] = "VISUAL_IDENTIFICATION"
    question["options"] = [
        {"id": "o-1", "label": "", "imageUrl": "/api/quizzes/options/images/11111111-1111-4111-8111-111111111111"},
        {"id": "o-2", "label": "", "imageUrl": "/api/quizzes/options/images/22222222-2222-4222-8222-222222222222"},
    ]
    question["correctOptionIds"] = ["o-2"]

    quizzes_router._validate_quiz_settings(payload["settings"], payload["questions"])
    assert quizzes_router._question_is_correct(question, "o-2")
    assert not quizzes_router._question_is_correct(question, "o-1")

    question["options"][0]["imageUrl"] = ""
    with pytest.raises(HTTPException) as missing_image:
        quizzes_router._validate_quiz_settings(payload["settings"], payload["questions"])
    assert "choix renseignés" in missing_image.value.detail

    question["options"][0]["imageUrl"] = "/api/quizzes/options/images/11111111-1111-4111-8111-111111111111"
    question["correctOptionIds"] = ["o-1", "o-2"]
    with pytest.raises(HTTPException) as multiple_correct:
        quizzes_router._validate_quiz_settings(payload["settings"], payload["questions"])
    assert "exactement une réponse correcte" in multiple_correct.value.detail


def test_form_question_checks_every_field_against_its_expected_answer(
    assessment_client: TestClient,
):
    image_id = "11111111-1111-4111-8111-111111111111"
    object_storage.put_bytes(
        quiz_image_storage.quiz_option_image_key(image_id),
        b"\x89PNG\r\n\x1a\nvalid-png",
        "image/png",
    )
    payload = _quiz_payload()
    question = payload["questions"][0]
    question.update(
        type="FORM",
        options=[],
        correctOptionIds=[],
        imageUrl=f"/quizzes/options/images/{image_id}",
        formFields=[
            {
                "id": "equipment",
                "label": "Équipement",
                "type": "TEXT",
                "correctAnswer": "Pompe A",
            },
            {
                "id": "pressure",
                "label": "Pression",
                "type": "NUMBER",
                "correctAnswer": "2.5",
            },
        ],
    )

    quizzes_router._validate_quiz_settings(payload["settings"], payload["questions"])

    assert quizzes_router._question_is_correct(
        question,
        {"equipment": "Pompe A", "pressure": "2.50"},
    )
    assert not quizzes_router._question_is_correct(
        question,
        {"equipment": "pompe a", "pressure": "2.50"},
    )
    assert not quizzes_router._question_is_correct(
        question,
        {"equipment": "Pompe A", "pressure": "3"},
    )
    assert not quizzes_router._question_is_correct(
        question,
        {"equipment": "Pompe A"},
    )
    assert quizzes_router._question_earned_points(
        question,
        {"equipment": "Pompe A", "pressure": "2.50"},
        4,
        True,
    ) == pytest.approx(4)
    assert quizzes_router._question_earned_points(
        question,
        {"equipment": "Pompe A", "pressure": "incorrect"},
        4,
        False,
    ) == pytest.approx(2)
    assert quizzes_router._question_earned_points(
        question,
        {"equipment": "Pompe A"},
        4,
        False,
    ) == pytest.approx(2)
    assert quizzes_router._question_earned_points(
        question,
        {},
        4,
        False,
    ) == 0
    question["points"] = 4
    quiz = SimpleNamespace(questions=[question], settings={"maxScore": 20})
    assert quizzes_router._score_quiz(
        quiz,
        {"q-1": {"equipment": "Pompe A", "pressure": "incorrect"}},
    ) == 10
    partial_fields = quizzes_router._form_field_results(
        question,
        {"equipment": "Pompe A", "pressure": "incorrect"},
        4,
    )
    assert partial_fields[0]["points_obtenus"] == 2
    assert partial_fields[0]["reussie"] is True
    assert partial_fields[1]["points_obtenus"] == 0
    assert partial_fields[1]["reussie"] is False
    assert quizzes_router._form_field_results(
        question,
        {"equipment": "Pompe A", "pressure": "2.50"},
        4,
    ) == [
        {
            "id": "equipment",
            "label": "Équipement",
            "reussie": True,
            "points_obtenus": 2,
            "points_possibles": 2,
            "reponse": "Pompe A",
            "reponse_correcte": "Pompe A",
        },
        {
            "id": "pressure",
            "label": "Pression",
            "reussie": True,
            "points_obtenus": 2,
            "points_possibles": 2,
            "reponse": "2.50",
            "reponse_correcte": "2.5",
        },
    ]
    learner_question = quizzes_router._public_questions([question], reveal_answers=False)[0]
    assert learner_question["formFields"] == [
        {"id": "equipment", "label": "Équipement", "type": "TEXT"},
        {"id": "pressure", "label": "Pression", "type": "NUMBER"},
    ]

    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    _start_timed_attempt(assessment_client, quiz_id)
    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={
            "answers": {
                "q-1": {"equipment": "Pompe A", "pressure": "incorrect"},
            },
        },
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == pytest.approx(10)
    assert attempt.json()["resultats"][0] == {
        "id": "q-1",
        "reussie": False,
        "feedback": "Revoyez la procédure. Les bonnes réponses sont : « Équipement : Pompe A », « Pression : 2.5 ».",
        "points_obtenus": 10,
        "points_possibles": 20,
        "champs_formulaire": [
            {
                "id": "equipment",
                "label": "Équipement",
                "reussie": True,
                "points_obtenus": 10,
                "points_possibles": 10,
                "reponse": "Pompe A",
                "reponse_correcte": "Pompe A",
            },
            {
                "id": "pressure",
                "label": "Pression",
                "reussie": False,
                "points_obtenus": 0,
                "points_possibles": 10,
                "reponse": "incorrect",
                "reponse_correcte": "2.5",
            },
        ],
    }


def test_quiz_option_image_upload_and_retrieval(
    assessment_client: TestClient,
):
    image = b"\x89PNG\r\n\x1a\nvalid-png-content"

    uploaded = assessment_client.post(
        "/api/quizzes/options/images",
        files={"file": ("option.png", image, "image/png")},
    )

    assert uploaded.status_code == 200, uploaded.text
    image_url = uploaded.json()["url"]
    retrieved = assessment_client.get(f"/api{image_url}")
    assert retrieved.status_code == 200
    assert retrieved.content == image
    assert retrieved.headers["content-type"] == "image/png"

    rejected = assessment_client.post(
        "/api/quizzes/options/images",
        files={"file": ("option.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert rejected.status_code == 400


def test_last_question_can_be_removed_from_an_existing_quiz_draft(
    assessment_client: TestClient,
):
    draft_payload = _quiz_payload()
    draft_payload["settings"]["questionBank"] = True
    created = assessment_client.post("/api/quizzes", json=draft_payload)
    assert created.status_code == 201

    empty_payload = _quiz_payload()
    empty_payload["settings"]["questionBank"] = True
    empty_payload["questions"] = []

    assert assessment_client.post("/api/quizzes", json=empty_payload).status_code == 422

    updated = assessment_client.put(
        f"/api/quizzes/{created.json()['id']}",
        json=empty_payload,
    )

    assert updated.status_code == 200
    assert updated.json()["questions"] == []
    assert (
        assessment_client.post(
            f"/api/quizzes/{created.json()['id']}/soumettre-validation"
        ).status_code
        == 400
    )


def test_approved_quiz_can_be_published_without_validation(assessment_client: TestClient):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]
    assert created.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 409

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"


def test_publishing_a_course_quiz_also_publishes_and_exposes_the_course(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours avec QCM publié"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201, created.text

    published = assessment_client.post(f"/api/quizzes/{created.json()['id']}/publier")
    assert published.status_code == 200, published.text

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    visible_courses = assessment_client.get("/api/courses/assigned-courses")
    assert visible_courses.status_code == 200, visible_courses.text
    assert course_id in {course["id"] for course in visible_courses.json()}
    with assessment_client.test_sessions() as session:
        course = session.get(Course, course_id)
        assert course is not None
        assert [assignment.matricule for assignment in course.assignations] == [
            "test-matricule"
        ]
    visible_quizzes = assessment_client.get("/api/quizzes/publies")
    assert visible_quizzes.status_code == 200, visible_quizzes.text
    assert created.json()["id"] in {quiz["id"] for quiz in visible_quizzes.json()}

    unassigned_token = _roles("apprenant")
    unassigned_token["sub"] = "unassigned-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: unassigned_token
    assert assessment_client.get("/api/courses/assigned-courses").json() == []
    assert assessment_client.get(f"/api/courses/{course_id}").status_code == 404
    assert created.json()["id"] not in {
        quiz["id"] for quiz in assessment_client.get("/api/quizzes/publies").json()
    }


def test_expired_quiz_is_hidden_from_learners_before_background_unpublishing(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, quiz_id)
    assert quiz is not None
    quiz.date_fin_publication = datetime.now(timezone.utc) - timedelta(seconds=1)
    session.commit()
    session_generator.close()

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    assert assessment_client.get("/api/quizzes/publies").json() == []
    assert assessment_client.get(f"/api/quizzes/{quiz_id}").status_code == 404


def test_scheduled_course_quiz_publication_publishes_its_course(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours avec QCM planifié"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201, created.text
    publication = datetime.now(timezone.utc) - timedelta(minutes=1)

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, created.json()["id"])
    assert quiz is not None
    quiz.statut = "PLANIFIE"
    quiz.date_publication_prevue = publication
    session.commit()

    assert publish_due_quizzes(session, now=datetime.now(timezone.utc)) == 1
    session.refresh(quiz)
    course = session.get(Course, course_id)
    assert course is not None
    assert quiz.statut == "PUBLIE"
    assert course.statut == "PUBLIE"
    assert course.publie_le is not None
    assert course.publie_le.replace(tzinfo=timezone.utc) == publication
    session_generator.close()


def test_republishing_quiz_creates_separate_tracking_cycle_without_resetting_attempt_limit(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours avec historique QCM"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    payload["settings"]["maxScore"] = 20
    payload["settings"]["passingScore"] = 14
    payload["settings"]["attemptsAllowed"] = 1
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201, created.text
    quiz_id = created.json()["id"]

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, quiz_id)
    learner = session.get(User, "test-learner")
    assert quiz is not None
    assert learner is not None
    quiz.assignations = [
        QuizAssignment(
            utilisateur_id=learner.id,
            matricule=learner.matricule,
            nom=learner.nom,
        )
    ]
    session.commit()
    session_generator.close()

    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200, published.text

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, quiz_id)
    learner = session.get(User, "test-learner")
    assert quiz is not None
    assert learner is not None
    first_cycle = quiz.cycles_publication[0]
    original_title = first_cycle.titre
    original_question_title = first_cycle.questions[0]["title"]
    session.add(
        QuizAttempt(
            quiz_id=quiz_id,
            utilisateur_id=learner.id,
            cycle_publication_id=first_cycle.id,
            reponses={"q-1": "o-1"},
            note_sur_20=20,
        )
    )
    session.commit()
    session_generator.close()

    unpublished = assessment_client.post(f"/api/quizzes/{quiz_id}/depublier")
    assert unpublished.status_code == 200, unpublished.text
    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, quiz_id)
    assert quiz is not None
    quiz.titre = "QCM version modifiée"
    quiz.questions = [
        {**quiz.questions[0], "title": "Question version modifiée"}
    ]
    quiz.settings = {
        **quiz.settings,
        "gradingMethod": "FIRST",
        "passingScore": 12,
    }
    session.commit()
    session_generator.close()

    republished = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert republished.status_code == 200, republished.text

    history = assessment_client.get(
        f"/api/quizzes/cours/{course_id}/quiz/{quiz_id}/cycles"
    )
    assert history.status_code == 200, history.text
    cycles = history.json()
    assert len(cycles) == 2
    assert cycles[0]["numero"] == 2
    assert cycles[0]["titre"] == "QCM version modifiée"
    assert cycles[0]["settings"]["passingScore"] == 12
    assert cycles[0]["participation"] == 0
    assert cycles[1]["numero"] == 1
    assert cycles[1]["titre"] == original_title
    assert cycles[1]["settings"]["passingScore"] == 14
    assert cycles[1]["nombre_questions"] == 1
    assert cycles[1]["participation"] == 1
    assert cycles[1]["depublie_le"] is not None

    current_tracking = assessment_client.get(f"/api/quizzes/cours/{course_id}/suivi")
    assert current_tracking.status_code == 200, current_tracking.text
    current_quiz_tracking = next(
        row for row in current_tracking.json() if row["quiz_id"] == quiz_id
    )
    assert current_quiz_tracking["numero_cycle"] == 2
    assert current_quiz_tracking["participation"] == 0

    old_cycle_participants = assessment_client.get(
        f"/api/quizzes/cours/{course_id}/quiz/{quiz_id}/participants",
        params={"cycle_id": cycles[1]["id"]},
    )
    assert old_cycle_participants.status_code == 200, old_cycle_participants.text
    old_participant = old_cycle_participants.json()["participants"][0]
    assert old_participant["questions"][0]["enonce"] == original_question_title
    current_cycle_participants = assessment_client.get(
        f"/api/quizzes/cours/{course_id}/quiz/{quiz_id}/participants",
        params={"cycle_id": cycles[0]["id"]},
    )
    assert current_cycle_participants.status_code == 200, current_cycle_participants.text
    assert current_cycle_participants.json()["participants"] == []

    old_cycle_question_failures = assessment_client.get(
        f"/api/quizzes/cours/{course_id}/quiz/{quiz_id}/questions",
        params={"cycle_id": cycles[1]["id"]},
    )
    assert old_cycle_question_failures.status_code == 200, old_cycle_question_failures.text
    assert old_cycle_question_failures.json()[0]["enonce"] == original_question_title

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token


def test_unpublishing_last_published_quiz_unpublishes_its_course(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours toujours publié"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    course = session.get(Course, course_id)
    assert course is not None
    course.statut = "PUBLIE"
    session.commit()
    session_generator.close()

    quiz_ids = []
    for _ in range(2):
        payload = _quiz_payload()
        payload["settings"]["courseId"] = course_id
        created = assessment_client.post("/api/quizzes", json=payload)
        assert created.status_code == 201
        quiz_ids.append(created.json()["id"])

        session_generator = app.dependency_overrides[obtenir_session]()
        session = next(session_generator)
        quiz = session.get(Quiz, created.json()["id"])
        assert quiz is not None
        quiz.statut = "PUBLIE"
        quiz.publie_le = datetime.now(timezone.utc)
        session.commit()
        session_generator.close()

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    unpublished = assessment_client.post(f"/api/quizzes/{quiz_ids[0]}/depublier")

    assert unpublished.status_code == 200, unpublished.text
    assert unpublished.json()["statut"] == "VALIDE_N1"
    assert unpublished.json()["publie_le"] is None
    course_after_unpublish = assessment_client.get(f"/api/courses/{course_id}")
    assert course_after_unpublish.status_code == 200
    assert course_after_unpublish.json()["statut"] == "PUBLIE"

    last_unpublished = assessment_client.post(f"/api/quizzes/{quiz_ids[1]}/depublier")
    assert last_unpublished.status_code == 200, last_unpublished.text
    course_after_last_unpublish = assessment_client.get(f"/api/courses/{course_id}")
    assert course_after_last_unpublish.status_code == 200
    assert course_after_last_unpublish.json()["statut"] == "VALIDE_N1"


def test_random_quiz_points_are_shared_and_learners_receive_their_score(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["settings"]["scoreMode"] = "RANDOM"
    payload["settings"]["maxScore"] = 20
    second_question = dict(payload["questions"][0])
    second_question["id"] = "q-2"
    payload["questions"].append(second_question)
    third_question = dict(payload["questions"][0])
    third_question["id"] = "q-3"
    payload["questions"].append(third_question)
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    assert created.json()["statut"] == "VALIDE_N1"
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    points = published.json()["settings"]["questionPoints"]
    assert set(points) == {"q-1", "q-2", "q-3"}
    assert sum(points.values()) == pytest.approx(20)
    assert max(points.values()) - min(points.values()) <= 0.01

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    available = assessment_client.get("/api/quizzes/publies")
    assert [quiz["id"] for quiz in available.json()] == [quiz_id]
    assert "correctOptionIds" not in available.json()[0]["questions"][0]
    assert "points" not in available.json()[0]["questions"][0]
    assert "maxScore" not in available.json()[0]["settings"]

    answers = {"q-1": "o-1", "q-2": "o-1", "q-3": "o-1"}
    _start_timed_attempt(assessment_client, quiz_id)
    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": answers},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == pytest.approx(20)
    assert attempt.json()["resultats"] == [
        {
            "id": f"q-{index}",
            "reussie": True,
            "feedback": "Exact.",
            "points_obtenus": points[f"q-{index}"],
            "points_possibles": points[f"q-{index}"],
            "champs_formulaire": [],
        }
        for index in range(1, 4)
    ]
    assert attempt.json()["reponses"] == answers

    retry_answers = {"q-1": "o-2", "q-2": "o-1", "q-3": "o-1"}
    _start_timed_attempt(assessment_client, quiz_id)
    retry = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": retry_answers},
    )
    assert retry.status_code == 200
    assert retry.json()["note_sur_20"] < 20
    assert retry.json()["resultats"][0] == {
        "id": "q-1",
        "reussie": False,
        "feedback": "Revoyez la procédure. La bonne réponse est « Consigner les énergies ».",
        "points_obtenus": 0,
        "points_possibles": points["q-1"],
        "champs_formulaire": [],
    }
    assert retry.json()["reponses"] == retry_answers

    exhausted_start = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives/demarrer"
    )
    assert exhausted_start.status_code == 409
    assert "nombre de tentatives autorisé" in exhausted_start.json()["detail"]

    exhausted_submit = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": answers},
    )
    assert exhausted_submit.status_code == 409
    assert "nombre de tentatives autorisé" in exhausted_submit.json()["detail"]

    refreshed = assessment_client.get("/api/quizzes/publies")
    saved_quiz = next(quiz for quiz in refreshed.json() if quiz["id"] == quiz_id)
    assert saved_quiz["settings"]["attemptsUsed"] == 2
    assert "note_sur_20" not in saved_quiz["settings"]["lastAttempt"]
    assert saved_quiz["settings"]["lastAttempt"]["reponses"] == retry_answers


def test_quiz_score_uses_configurable_maximum(assessment_client: TestClient):
    payload = _quiz_payload()
    payload["settings"]["maxScore"] = 12.5
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]

    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    _start_timed_attempt(assessment_client, quiz_id)
    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-1": "o-1"}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == pytest.approx(12.5)


def test_learner_can_skip_a_required_question_and_receives_zero_for_it(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    _start_timed_attempt(assessment_client, quiz_id)

    unanswered = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {}},
    )
    assert unanswered.status_code == 422

    skipped = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {}, "skippedQuestionIds": ["q-1"]},
    )

    assert skipped.status_code == 200
    assert skipped.json()["reponses"] == {}
    assert skipped.json()["resultats"] == [
        {
            "id": "q-1",
            "reussie": False,
            "feedback": "Revoyez la procédure. La bonne réponse est « Consigner les énergies ».",
            "points_obtenus": 0,
            "points_possibles": 20,
            "champs_formulaire": [],
        }
    ]
    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    attempt = session.get(QuizAttempt, skipped.json()["id"])
    assert attempt is not None
    assert attempt.note_sur_20 == 0
    session_generator.close()


def test_quiz_duration_is_independent_from_course_schedule_on_create_and_update(
    assessment_client: TestClient,
):
    course_id = "f135de64-206f-4eb6-84d4-f98982ce8502"
    session_generator = app.dependency_overrides[obtenir_session]()
    db = next(session_generator)
    db.add(
        Course(
            id=course_id,
            titre="Cours avec durée programmée",
            processus_id="test-processus",
            cree_par="test-manager",
            duree_quiz_minutes=7,
        )
    )
    db.commit()
    session_generator.close()

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    payload["settings"]["durationMinutes"] = 20
    created = assessment_client.post("/api/quizzes", json=payload)

    assert created.status_code == 201
    assert created.json()["duree_minutes"] == 20

    payload["settings"]["durationMinutes"] = 20
    updated = assessment_client.put(f"/api/quizzes/{created.json()['id']}", json=payload)

    assert updated.status_code == 200
    assert updated.json()["duree_minutes"] == 20


def test_timed_quiz_attempt_requires_and_reuses_a_server_session(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    assert assessment_client.post(f"/api/quizzes/{quiz_id}/publier").status_code == 200

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    answers = {"q-1": "o-1"}
    without_session = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": answers},
    )
    assert without_session.status_code == 409

    session = _start_timed_attempt(assessment_client, quiz_id)
    resumed_session = _start_timed_attempt(assessment_client, quiz_id)
    assert resumed_session["session_id"] == session["session_id"]
    assert session["duree_minutes"] == 10

    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": answers},
    )
    assert attempt.status_code == 200
    assert attempt.json()["reponses"] == answers


def test_expired_quiz_attempts_are_finalized_with_zero_for_missing_answers(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["settings"]["durationMinutes"] = 1
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    assert assessment_client.post(f"/api/quizzes/{quiz_id}/publier").status_code == 200

    session_generator = app.dependency_overrides[obtenir_session]()
    db = next(session_generator)
    start = datetime.now(timezone.utc) - timedelta(minutes=2)
    attempt_session = QuizAttemptSession(
        quiz_id=quiz_id,
        utilisateur_id="test-learner",
        demarree_le=start,
    )
    db.add(attempt_session)
    db.commit()

    assert finaliser_tentatives_quiz_expirees(db, now=datetime.now(timezone.utc)) == 1
    saved_attempt = db.query(QuizAttempt).filter(QuizAttempt.quiz_id == quiz_id).one()
    assert saved_attempt is not None
    assert saved_attempt.note_sur_20 == 0
    assert saved_attempt.reponses == {}
    assert attempt_session.soumise_le is not None
    assert finaliser_tentatives_quiz_expirees(db, now=datetime.now(timezone.utc)) == 0
    session_generator.close()


def test_course_quiz_tracking_reports_participation_grades_and_question_extremes(
    assessment_client: TestClient,
):
    session_generator = app.dependency_overrides[obtenir_session]()
    db = next(session_generator)
    db.add(
        User(
            id="waiting-user-id",
            keycloak_subject="learner-waiting-subject",
            nom="Waiting",
            prenom="Learner",
            email="waiting@example.test",
            matricule="MAT-02",
        )
    )
    db.add(
        Course(
            id="tracking-course",
            titre="Cours de suivi",
            processus_id="test-processus",
            cree_par="test-manager",
            assignations=[
                CourseAssignment(
                    utilisateur_id="test-matricule",
                    matricule="test-matricule",
                    nom="Learner",
                ),
                CourseAssignment(
                    utilisateur_id="MAT-02",
                    matricule="MAT-02",
                    nom="Learner Waiting",
                ),
            ],
        )
    )
    db.commit()
    session_generator.close()

    payload = _quiz_payload()
    payload["settings"]["courseId"] = "tracking-course"
    payload["questions"].append(
        {
            **payload["questions"][0],
            "id": "q-2",
            "title": "Quelle étape faut-il éviter ?",
            "correctOptionIds": ["o-1"],
        }
    )
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]

    session_generator = app.dependency_overrides[obtenir_session]()
    db = next(session_generator)
    quiz = db.get(Quiz, quiz_id)
    assert quiz is not None
    quiz.assignations.clear()
    db.flush()
    quiz.assignations = [
        QuizAssignment(
            quiz_id=quiz_id,
            utilisateur_id="test-matricule",
            matricule="test-matricule",
            nom="Learner Test",
        ),
        QuizAssignment(
            quiz_id=quiz_id,
            utilisateur_id="MAT-02",
            matricule="MAT-02",
            nom="Learner Waiting",
        ),
    ]
    db.commit()
    session_generator.close()

    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    _start_timed_attempt(assessment_client, quiz_id)
    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-1": "o-1", "q-2": "o-2"}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == pytest.approx(20)

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    summary = assessment_client.get("/api/quizzes/cours/tracking-course/suivi")
    assert summary.status_code == 200
    assert summary.json() == [
        {
            "quiz_id": quiz_id,
            "titre": "Sécurité machine — vérification des acquis",
            "nombre_questions": 2,
            "nombre_apprenants": 2,
            "participation": 1,
            "en_attente": 1,
            "note_min": 10.0,
            "note_max": 10.0,
            "note_moyenne": 10.0,
        }
    ]

    pending = assessment_client.get(
        f"/api/quizzes/cours/tracking-course/quiz/{quiz_id}/pending"
    )
    assert pending.status_code == 200
    assert pending.json() == {
        "participants": [{"matricule": "MAT-02", "nom_complet": "Learner Waiting"}]
    }

    participants = assessment_client.get(
        f"/api/quizzes/cours/tracking-course/quiz/{quiz_id}/participants"
    )
    assert participants.status_code == 200
    participant = participants.json()["participants"][0]
    assert participant["matricule"] == "test-matricule"
    assert participant["nom_complet"] == "Learner"
    assert participant["note_sur_20"] == 10.0
    assert participant["demarree_le"]
    assert participant["soumise_le"]
    assert participant["temps_utilise_secondes"] is not None
    assert participant["temps_utilise_secondes"] >= 0
    assert [
        (
            question["enonce"],
            question["reussie"],
            question["points_obtenus"],
            question["reponse"],
            question["reponse_correcte"],
        )
        for question in participant["questions"]
    ] == [
        ("Quelle est la première étape ?", True, 10.0, "Consigner les énergies", "Consigner les énergies"),
        ("Quelle étape faut-il éviter ?", False, 0.0, "Retirer le carter", "Consigner les énergies"),
    ]

    question_failures = assessment_client.get(
        f"/api/quizzes/cours/tracking-course/quiz/{quiz_id}/questions"
    )
    assert question_failures.status_code == 200
    assert question_failures.json() == [
        {
            "id": "q-1",
            "enonce": "Quelle est la première étape ?",
            "echecs": 0,
            "total_participants": 1,
            "taux_echec": 0.0,
            "apprenants_en_echec": [],
        },
        {
            "id": "q-2",
            "enonce": "Quelle étape faut-il éviter ?",
            "echecs": 1,
            "total_participants": 1,
            "taux_echec": 100.0,
            "apprenants_en_echec": [
                {"matricule": "test-matricule", "nom_complet": "Learner"}
            ],
        },
    ]


def test_random_quiz_requires_enough_points_for_each_question(assessment_client: TestClient):
    payload = _quiz_payload()
    payload["settings"]["scoreMode"] = "RANDOM"
    payload["settings"]["maxScore"] = 0.01
    payload["questions"] = [dict(payload["questions"][0], id=f"q-{index}") for index in range(1, 3)]

    created = assessment_client.post("/api/quizzes", json=payload)

    assert created.status_code == 422
    assert "0,01 point à chaque question" in created.json()["detail"]


def test_approved_quiz_can_be_scheduled(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]
    assert created.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    scheduled_date = datetime.now(timezone.utc) + timedelta(days=1)
    scheduled = assessment_client.put(
        f"/api/quizzes/{quiz_id}/planification",
        json={"date_publication_prevue": scheduled_date.isoformat()},
    )

    assert scheduled.status_code == 200
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["date_publication_prevue"] is not None

    updated_payload = _quiz_payload()
    updated_payload["settings"]["title"] = "Quiz modifié après planification"
    updated = assessment_client.put(f"/api/quizzes/{quiz_id}", json=updated_payload)

    assert updated.status_code == 200
    assert updated.json()["statut"] == "VALIDE_N1"
    assert updated.json()["date_publication_prevue"] is None


def test_course_owner_can_schedule_one_quiz_without_changing_published_course(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours déjà publié"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    course = session.get(Course, course_id)
    assert course is not None
    course.statut = "PUBLIE"
    session.commit()
    session_generator.close()

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    other_payload = _quiz_payload()
    other_payload["settings"]["courseId"] = course_id
    other_payload["settings"]["title"] = "Autre QCM du cours"
    other_created = assessment_client.post("/api/quizzes", json=other_payload)
    assert other_created.status_code == 201

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    quiz = session.get(Quiz, created.json()["id"])
    assert quiz is not None
    quiz.cree_par = "test-learner"
    session.commit()
    session_generator.close()

    scheduled_date = datetime.now(timezone.utc) + timedelta(days=1)
    scheduled = assessment_client.put(
        f"/api/quizzes/{created.json()['id']}/planification",
        json={
            "date_publication_prevue": scheduled_date.isoformat(),
            "assignedUserIds": ["test-matricule"],
        },
    )

    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["cours_id"] == course_id
    assert scheduled.json()["statut"] == "PLANIFIE"
    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    other_quiz = session.get(Quiz, other_created.json()["id"])
    assert other_quiz is not None
    assert other_quiz.statut == "VALIDE_N1"
    assert other_quiz.date_publication_prevue is None
    session_generator.close()
    course_after_schedule = assessment_client.get(f"/api/courses/{course_id}")
    assert course_after_schedule.status_code == 200
    assert course_after_schedule.json()["statut"] == "PUBLIE"


def test_quiz_audience_is_assigned_after_validation_before_publication(
    assessment_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    learner = {"id": "test-matricule", "matricule": "test-matricule", "nom": "Learner"}
    monkeypatch.setattr(
        quizzes_router,
        "_resolve_quiz_assignments",
        lambda settings, gpao, reference: (
            [learner] if settings.get("assignedUserIds") == ["test-matricule"] else []
        ),
    )
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]
    assert created.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    scheduled_date = datetime.now(timezone.utc) + timedelta(days=1)
    without_audience = assessment_client.put(
        f"/api/quizzes/{quiz_id}/planification",
        json={"date_publication_prevue": scheduled_date.isoformat()},
    )
    assert without_audience.status_code == 422

    audience_saved = assessment_client.put(
        f"/api/quizzes/{quiz_id}/planification",
        json={
            "date_publication_prevue": None,
            "assignedUserIds": ["test-matricule"],
        },
    )
    assert audience_saved.status_code == 200
    assert audience_saved.json()["settings"]["assignedUserIds"] == ["test-matricule"]

    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"


def test_matrix_quiz_is_graded_and_its_answer_key_is_hidden_from_learners(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["questions"] = [
        {
            "id": "q-matrix",
            "type": "MATRIX",
            "title": "Associez chaque équipement à sa consigne.",
            "description": "",
            "required": True,
            "points": 1,
            "options": [],
            "matrixRows": [
                {"id": "row-a", "label": "Pompe"},
                {"id": "row-b", "label": "Vanne"},
            ],
            "matrixColumns": [
                {"id": "column-a", "label": "Isoler"},
                {"id": "column-b", "label": "Verrouiller"},
            ],
            "correctMatrix": {"row-a": "column-a", "row-b": "column-b"},
        }
    ]
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]
    assert created.json()["statut"] == "VALIDE_N1"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    assert assessment_client.post(f"/api/quizzes/{quiz_id}/publier").status_code == 200

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    learner_quiz = assessment_client.get(f"/api/quizzes/{quiz_id}")
    assert learner_quiz.status_code == 200
    assert "correctMatrix" not in learner_quiz.json()["questions"][0]

    _start_timed_attempt(assessment_client, quiz_id)
    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-matrix": {"row-a": "column-a", "row-b": "column-b"}}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == pytest.approx(20)
    assert attempt.json()["reponses"] == {
        "q-matrix": {"row-a": "column-a", "row-b": "column-b"}
    }


def test_saved_quizzes_can_be_deleted_but_published_quizzes_are_read_only(
    assessment_client: TestClient,
):
    draft_payload = _quiz_payload()
    draft_payload["settings"]["questionBank"] = True
    draft = assessment_client.post("/api/quizzes", json=draft_payload).json()
    deleted = assessment_client.delete(f"/api/quizzes/{draft['id']}")
    assert deleted.status_code == 204

    approved = assessment_client.post("/api/quizzes", json=_quiz_payload()).json()
    assert approved["statut"] == "VALIDE_N1"

    deleted_approved = assessment_client.delete(f"/api/quizzes/{approved['id']}")
    assert deleted_approved.status_code == 204

    published = assessment_client.post("/api/quizzes", json=_quiz_payload()).json()
    published_response = assessment_client.post(f"/api/quizzes/{published['id']}/publier")
    assert published_response.status_code == 200

    cannot_delete_published = assessment_client.delete(f"/api/quizzes/{published['id']}")
    assert cannot_delete_published.status_code == 409


def test_quiz_can_be_linked_to_a_course_and_link_is_persisted(assessment_client: TestClient):
    token = _roles("manager")
    token["preferred_username"] = "test-manager"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token

    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours de test"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    payload = _quiz_payload()
    payload["settings"]["documentId"] = ""
    payload["settings"]["courseId"] = course_id
    created = assessment_client.post("/api/quizzes", json=payload)

    assert created.status_code == 201
    assert created.json()["cours_id"] == course_id

    listed = assessment_client.get("/api/quizzes")
    saved_quiz = next(quiz for quiz in listed.json() if quiz["id"] == created.json()["id"])
    assert saved_quiz["cours_id"] == course_id
    assert saved_quiz["settings"]["courseId"] == course_id
    delete_linked_course = assessment_client.delete(f"/api/courses/{course_id}")
    assert delete_linked_course.status_code == 200
    remaining_quizzes = assessment_client.get("/api/quizzes").json()
    assert all(quiz["id"] != created.json()["id"] for quiz in remaining_quizzes)


def test_quiz_can_be_duplicated_only_to_a_course_with_the_same_perimeter(
    assessment_client: TestClient,
):
    course_ids = []
    for process_id, title, extra_fields in (
        ("test-processus", "Cours source", {}),
        ("test-processus", "Cours cible", {}),
        (
            "test-processus",
            "Cours autre périmètre",
            {"ligne_id": "test-ligne", "plan_id": "test-plan", "fonction_id": "test-fonction"},
        ),
    ):
        response = assessment_client.post(
            "/api/courses/",
            json={"processus_id": process_id, "titre": title, **extra_fields},
        )
        assert response.status_code == 201, response.text
        course_ids.append(response.json()["id"])
    source_id, target_id, other_perimeter_id = course_ids

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    session.add_all(
        [
            CourseModule(
                id="duplicate-source-module",
                cours_id=source_id,
                titre="Module partagé",
                ordre=1,
            ),
            CourseModule(
                id="duplicate-target-module",
                cours_id=target_id,
                titre="module partagé",
                ordre=1,
            ),
        ]
    )
    session.commit()
    session_generator.close()

    payload = _quiz_payload()
    payload["settings"]["courseId"] = source_id
    payload["settings"]["moduleId"] = "duplicate-source-module"
    payload["settings"]["assignedUserIds"] = ["test-matricule"]
    source = assessment_client.post("/api/quizzes", json=payload)
    assert source.status_code == 201

    duplicated = assessment_client.post(
        f"/api/quizzes/{source.json()['id']}/dupliquer-vers/{target_id}",
    )
    assert duplicated.status_code == 201, duplicated.text
    assert duplicated.json()["cours_id"] == target_id
    assert duplicated.json()["module_id"] == "duplicate-target-module"
    assert duplicated.json()["titre"] == "QCM_Cours_cible_1"
    assert duplicated.json()["settings"]["assignedUserIds"] == []

    duplicated_in_same_course = assessment_client.post(
        f"/api/quizzes/{source.json()['id']}/dupliquer-vers/{source_id}",
    )
    assert duplicated_in_same_course.status_code == 201, duplicated_in_same_course.text
    assert duplicated_in_same_course.json()["cours_id"] == source_id
    assert duplicated_in_same_course.json()["module_id"] == "duplicate-source-module"
    assert duplicated_in_same_course.json()["titre"] == "QCM_Cours_source_2"

    invalid_target = assessment_client.post(
        f"/api/quizzes/{source.json()['id']}/dupliquer-vers/{other_perimeter_id}",
    )
    assert invalid_target.status_code == 422


def test_quiz_can_be_duplicated_within_its_own_course_using_the_next_position(
    assessment_client: TestClient,
):
    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours source"},
    )
    assert course_response.status_code == 201, course_response.text
    course_id = course_response.json()["id"]

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    session.add(
        CourseModule(
            id="duplicate-self-module",
            cours_id=course_id,
            titre="Module source",
            ordre=1,
        )
    )
    session.commit()
    session_generator.close()

    payload = _quiz_payload()
    payload["settings"]["courseId"] = course_id
    payload["settings"]["moduleId"] = "duplicate-self-module"
    source = assessment_client.post("/api/quizzes", json=payload)
    assert source.status_code == 201, source.text

    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    source_quiz = session.get(Quiz, source.json()["id"])
    assert source_quiz is not None
    source_quiz.settings = {
        **source_quiz.settings,
        "attemptsUsed": 1,
        "lastAttempt": {"id": "previous-attempt"},
    }
    session.commit()
    session_generator.close()

    duplicated = assessment_client.post(
        f"/api/quizzes/{source.json()['id']}/dupliquer-vers/{course_id}",
    )

    assert duplicated.status_code == 201, duplicated.text
    assert duplicated.json()["id"] != source.json()["id"]
    assert duplicated.json()["cours_id"] == course_id
    assert duplicated.json()["module_id"] == "duplicate-self-module"
    assert duplicated.json()["titre"] == "QCM_Cours_source_2"
    assert "attemptsUsed" not in duplicated.json()["settings"]
    assert "lastAttempt" not in duplicated.json()["settings"]
    session_generator = app.dependency_overrides[obtenir_session]()
    session = next(session_generator)
    bank_and_quizzes = session.scalars(
        select(Quiz).where(Quiz.cours_id == course_id)
    ).all()
    question_banks = [
        item for item in bank_and_quizzes if item.settings.get("questionBank") is True
    ]
    assert len(question_banks) == 1
    assert question_banks[0].titre == "QCM_Cours_source"
    assert question_banks[0].questions == session.get(Quiz, source.json()["id"]).questions
    session_generator.close()


def test_quiz_rejects_correct_answer_that_is_not_one_of_its_options(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["questions"][0]["correctOptionIds"] = ["not-an-option"]

    response = assessment_client.post("/api/quizzes", json=payload)

    assert response.status_code == 422
    assert "réponse correcte valide" in response.json()["detail"]


def test_custom_question_scores_cannot_exceed_maximum(assessment_client: TestClient):
    payload = _quiz_payload()
    payload["settings"]["scoreMode"] = "CUSTOM"
    payload["settings"]["maxScore"] = 2
    payload["questions"][0]["points"] = 3

    over_question_limit = assessment_client.post("/api/quizzes", json=payload)

    assert over_question_limit.status_code == 422
    assert "égal à la note maximale configurée" in over_question_limit.json()["detail"]

    payload["questions"][0]["points"] = 1.5
    under_total = assessment_client.post("/api/quizzes", json=payload)

    assert under_total.status_code == 422
    assert "égal à la note maximale configurée" in under_total.json()["detail"]

    second_question = dict(payload["questions"][0], id="q-2")
    payload["questions"].append(second_question)
    over_total = assessment_client.post("/api/quizzes", json=payload)

    assert over_total.status_code == 422

    payload["questions"][1]["points"] = 0.5
    at_limit = assessment_client.post("/api/quizzes", json=payload)

    assert at_limit.status_code == 201

    payload["settings"]["scoreMode"] = "RANDOM"
    payload["settings"]["questionPoints"] = {"q-1": 2.01, "q-2": 0}
    over_random_total = assessment_client.post("/api/quizzes", json=payload)

    assert over_random_total.status_code == 422
    assert "égal à la note maximale configurée" in over_random_total.json()["detail"]


def test_quiz_generation_uses_module_sources_and_returns_an_unpersisted_draft(
    assessment_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(quiz_generation.settings, "groq_api_key", "test-groq-api-key")
    monkeypatch.setattr(quiz_generation.settings, "groq_model", "openai/gpt-oss-120b")
    token = _roles("manager")
    token["preferred_username"] = "test-manager"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token
    course = assessment_client.post(
        "/api/courses/",
        json={
            "processus_id": "test-processus",
            "titre": "Cours génération",
            "modules": [
                {
                    "titre": "Module sources",
                    "ordre": 1,
                    "contenu_texte": "Le contrôle de pression précède la purge du circuit.",
                    "lecons": [
                        {
                            "titre": "Contrôles préalables",
                            "contenu_texte": "<p>Confirmer l’arrêt de la pompe.</p>",
                            "sous_chapitres": [
                                {
                                    "titre": "Contrôle détaillé",
                                    "contenu_texte": "<p>Inspecter la vanne <strong>avant le redémarrage</strong>.</p>",
                                }
                            ],
                        }
                    ],
                }
            ],
        },
    ).json()
    module_id = course["modules"][0]["id"]
    generated_questions = {
        "questions": [
            {
                "type": "SINGLE_CHOICE",
                "titre": "Quelle opération précède la purge ?",
                "description": "",
                "options": [
                    {"label": "Le contrôle de pression", "correcte": True},
                    {"label": "Le démontage du circuit", "correcte": False},
                ],
                "reponse_correcte": "",
                "minimum": None,
                "maximum": None,
                "source_id": module_id,
                "feedback_correct": "",
                "feedback_incorrect": "",
                "extrait_source": "Le contrôle de pression précède la purge du circuit.",
            },
            {
                "type": "TRUE_FALSE",
                "titre": "La purge précède le contrôle de pression.",
                "description": "",
                "reponse_correcte": "Faux",
                "minimum": None,
                "maximum": None,
                "source_id": module_id,
                "feedback_correct": "",
                "feedback_incorrect": "",
                "extrait_source": "Le contrôle de pression précède la purge du circuit.",
            },
        ]
    }

    def fake_groq_post(url, **kwargs):
        assert url == "https://api.groq.com/openai/v1/chat/completions"
        assert kwargs["headers"]["Authorization"].startswith("Bearer ")
        request = kwargs["json"]
        assert request["model"] == "openai/gpt-oss-120b"
        assert request["stream"] is False
        assert request["max_completion_tokens"] == 3072
        assert "max_tokens" not in request
        assert request["reasoning_effort"] == "low"
        assert request["response_format"] == {"type": "json_object"}
        assert "provider" not in request
        assert "au moins deux options distinctes" in request["messages"][0]["content"]
        assert "source_id doit correspondre exactement" in request["messages"][0]["content"]
        assert "lignes_matrice, colonnes_matrice" in request["messages"][0]["content"]
        request_content = json.loads(request["messages"][1]["content"])
        assert request_content["module"]["id"] == module_id
        sources = request_content["sources"]
        assert [(source["type"], source["title"]) for source in sources] == [
            ("module", "Module sources"),
            ("chapitre", "Contrôles préalables"),
            ("sous_chapitre", "Contrôle détaillé"),
        ]
        assert sources[1]["text"] == "Confirmer l’arrêt de la pompe."
        assert sources[2]["text"] == "Inspecter la vanne avant le redémarrage."
        assert sources[2]["parent_id"] == sources[1]["id"]
        assert sources[2]["hierarchy"] == (
            "Module sources > Contrôles préalables > Contrôle détaillé"
        )
        assert kwargs["timeout"] == quiz_generation.settings.groq_timeout_seconds
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-oss-120b",
                "choices": [
                    {
                        "message": {"role": "assistant", "content": json.dumps(generated_questions)},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 100, "completion_tokens": 250},
            },
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(quiz_generation.httpx, "post", fake_groq_post)
    response = assessment_client.post(
        "/api/quizzes/generer",
        json={
            "cours_id": course["id"],
            "module_id": module_id,
            "titre": "Quiz du module",
            "nombre_questions": 2,
            "difficulte": "INTERMEDIAIRE",
            "types_question": ["SINGLE_CHOICE", "TRUE_FALSE"],
            "langue": "fr",
        },
    )

    assert response.status_code == 200, response.text
    draft = response.json()
    assert draft["settings"]["courseId"] == course["id"]
    assert draft["settings"]["moduleId"] == module_id
    assert len(draft["questions"]) == 2
    assert draft["questions"][0]["correctOptionIds"]
    assert draft["questions"][1]["correctOptionIds"] == [draft["questions"][1]["options"][1]["id"]]
    assert draft["questions"][0]["source"]["moduleId"] == module_id
    assert draft["questions"][0]["source"]["excerpt"] == generated_questions["questions"][0]["extrait_source"]
    assert assessment_client.get("/api/quizzes").json() == []


def test_quiz_generation_requires_groq_api_key(
    assessment_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(quiz_generation.settings, "groq_api_key", "")
    token = _roles("manager")
    token["preferred_username"] = "test-manager"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token
    course = assessment_client.post(
        "/api/courses/",
        json={
            "processus_id": "test-processus",
            "titre": "Cours sans clé Groq",
            "modules": [{"titre": "Module", "ordre": 1, "contenu_texte": "Texte", "lecons": []}],
        },
    ).json()

    response = assessment_client.post(
        "/api/quizzes/generer",
        json={
            "cours_id": course["id"],
            "module_id": course["modules"][0]["id"],
            "titre": "Quiz",
            "nombre_questions": 1,
            "types_question": ["SINGLE_CHOICE"],
        },
    )

    assert response.status_code == 503
    assert "GROQ_API_KEY" in response.json()["detail"]


def test_groq_rate_limit_returns_retryable_service_unavailable():
    response = httpx.Response(
        429,
        json={"error": {"message": "Free model rate limit exceeded."}},
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 503
    assert "limite de requêtes Groq" in error.value.detail


def test_groq_tpm_rate_limit_explains_when_to_retry_without_blaming_context():
    response = httpx.Response(
        429,
        json={
            "error": {
                "message": (
                    "Rate limit reached on tokens per minute (TPM): Limit 8000, Used 4283, "
                    "Requested 5178. Please try again in 10.9575s."
                )
            }
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 503
    assert "tokens par minute" in error.value.detail
    assert "11 secondes" in error.value.detail
    assert "pas nécessairement trop volumineux" in error.value.detail


def test_groq_schema_failure_returns_clear_message_without_provider_payload():
    response = httpx.Response(
        400,
        json={
            "error": {
                "message": (
                    "Generated JSON does not match the expected schema. "
                    "jsonschema missing properties: source_id; failed_generation=raw details"
                )
            }
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 502
    assert "quiz incomplet ou au mauvais format" in error.value.detail
    assert "raw details" not in error.value.detail


def test_groq_validation_error_names_invalid_question_fields():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "questions": [
                                    {"type": "UNSUPPORTED", "titre": "Question"}
                                ]
                            }
                        )
                    },
                    "finish_reason": "stop",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 502
    assert "questions.0.type" in error.value.detail


def test_groq_normalizes_null_optional_fields_and_title_alias():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "questions": [
                                    {
                                        "type": "SHORT_TEXT",
                                        "title": "Quelle valeur est attendue ?",
                                        "description": None,
                                        "options": None,
                                        "lignes_matrice": None,
                                        "colonnes_matrice": None,
                                        "reponse_correcte": "5",
                                        "minimum": "",
                                        "maximum": "",
                                    }
                                ]
                            }
                        )
                    },
                    "finish_reason": "stop",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    result = quiz_generation._parse_groq_response(response)
    question = result.questions[0]

    assert question.titre == "Quelle valeur est attendue ?"
    assert question.description == ""
    assert question.options == []
    assert question.lignes_matrice == []
    assert question.colonnes_matrice == []
    assert question.minimum is None
    assert question.maximum is None


def test_groq_normalizes_option_label_and_correctness_aliases():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "questions": [
                                    {
                                        "type": "SINGLE_CHOICE",
                                        "titre": "Quelle réponse est correcte ?",
                                        "options": [
                                            {"text": "La réponse A", "is_correct": True},
                                            {"texte": "La réponse B", "correct": False},
                                        ],
                                    }
                                ]
                            }
                        )
                    },
                    "finish_reason": "stop",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    result = quiz_generation._parse_groq_response(response)

    assert [option.label for option in result.questions[0].options] == [
        "La réponse A",
        "La réponse B",
    ]
    assert [option.correcte for option in result.questions[0].options] == [True, False]


def test_groq_normalizes_list_of_correct_answers_without_raising():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "questions": [
                                    {
                                        "type": "MULTIPLE_CHOICE",
                                        "titre": "Quelles réponses sont exactes ?",
                                        "options": ["Option A", "Option B", "Option C"],
                                        "reponse_correcte": ["Option B", "Option C"],
                                    }
                                ]
                            }
                        )
                    },
                    "finish_reason": "stop",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    result = quiz_generation._parse_groq_response(response)
    question = result.questions[0]

    assert question.reponse_correcte == "Option B; Option C"
    assert [option.correcte for option in question.options] == [False, True, True]


def test_quiz_generation_request_rejects_more_than_ten_questions():
    with pytest.raises(ValidationError):
        quiz_generation.QuizGenerationRequest(
            cours_id="course-1",
            module_id="module-1",
            titre="Quiz",
            nombre_questions=11,
            types_question=["SINGLE_CHOICE"],
        )


def test_groq_extracts_json_from_markdown_fenced_response():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {"content": '```json\n{"questions":[]}\n```'},
                    "finish_reason": "stop",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    result = quiz_generation._parse_groq_response(response)

    assert result.questions == []


def test_groq_extracts_text_from_content_blocks_without_a_type():
    response = httpx.Response(
        200,
        json={
            "model": "provider/model:free",
            "choices": [
                {
                    "message": {"content": [{"text": '{"questions":[]}'}]},
                    "finish_reason": "stop",
                }
            ],
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    result = quiz_generation._parse_groq_response(response)

    assert result.questions == []


def test_groq_reports_when_response_has_no_final_content(caplog: pytest.LogCaptureFixture):
    response = httpx.Response(
        200,
        json={
            "model": "provider/model:free",
            "choices": [
                {
                    "message": {"content": None, "reasoning": "reasoning omitted"},
                    "finish_reason": "stop",
                }
            ],
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 502
    assert "sans contenu de quiz" in error.value.detail
    assert "has_reasoning=True" in caplog.text


def test_groq_reports_truncated_response_clearly():
    response = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {"content": '{"questions":['},
                    "finish_reason": "length",
                }
            ]
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 502
    assert "a été coupée" in error.value.detail


def test_fill_in_the_blank_generation_does_not_return_choice_options():
    question = quiz_generation.QuizGenerationQuestion(
        type="FILL_IN_THE_BLANK",
        titre="La monnaie était frappée par un ____.",
        description="",
        options=[{"label": "changeur", "correcte": False}],
        reponse_correcte="trapeziste",
        source_id="module-1",
        extrait_source="",
    )

    generated = quiz_generation._question_payload(
        question,
        "module-1",
        "Module de test",
        {
            "module-1": {
                "type": "module",
                "title": "Module de test",
                "text": "La monnaie était frappée par un trapeziste.",
                "hierarchy": "",
            }
        },
    )

    assert generated["type"] == "FILL_IN_THE_BLANK"
    assert generated["title"].count("____") == 1
    assert generated["options"] == []
    assert generated["correctOptionIds"] == []
    assert generated["correctAnswer"] == "trapeziste"


def test_quiz_generation_repairs_a_missing_fill_in_the_blank_marker(
    monkeypatch: pytest.MonkeyPatch,
):
    source_text = "À partir de 1640, la Banque d’Amsterdam délivrait des certificats négociables."
    generated_question = {
        "type": "FILL_IN_THE_BLANK",
        "titre": "Monnaie papier a ____",
        "description": source_text,
        "options": [],
        "lignes_matrice": [],
        "colonnes_matrice": [],
        "reponse_correcte": "Amsterdam",
        "minimum": None,
        "maximum": None,
        "feedback_correct": "",
        "feedback_incorrect": "",
        "extrait_source": source_text,
    }

    def fake_groq_post(*args, **kwargs):
        return httpx.Response(
            200,
            json={
                "model": "openai/gpt-oss-120b",
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {"questions": [generated_question]},
                                ensure_ascii=False,
                            )
                        },
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 1, "completion_tokens": 1},
            },
            request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
        )

    monkeypatch.setattr(quiz_generation.settings, "groq_api_key", "test-groq-api-key")
    monkeypatch.setattr(quiz_generation.httpx, "post", fake_groq_post)
    request = quiz_generation.QuizGenerationRequest(
        cours_id="course-1",
        module_id="module-1",
        titre="Quiz de test",
        nombre_questions=1,
        types_question=["FILL_IN_THE_BLANK"],
    )
    context = {
        "module_id": "module-1",
        "module_title": "Module de test",
        "course_id": "course-1",
        "course_title": "Cours de test",
        "sources": [
            {
                "id": "module-1",
                "type": "module",
                "title": "Module de test",
                "hierarchy": "",
                "text": source_text,
            }
        ],
    }

    draft = quiz_generation.generate_quiz_draft(request, context)

    assert draft.questions[0].title == (
        "À partir de 1640, la Banque d’____ délivrait des certificats négociables."
    )
    assert draft.questions[0].description == ""
    assert draft.questions[0].correctAnswer == "Amsterdam"
    assert draft.questions[0].options == []


def test_quiz_generation_recovers_citation_from_valid_source_id():
    question = quiz_generation.QuizGenerationQuestion(
        type="SHORT_TEXT",
        titre="Quelle étape précède le démarrage ?",
        source_id="source-1",
    )
    source = {
        "id": "source-1",
        "title": "Procédure",
        "text": "Fermer la vanne avant le démarrage. Vérifier la pression ensuite.",
    }

    resolved_source = quiz_generation._resolve_question_source(question, {"source-1": source})

    assert resolved_source is source
    assert question.extrait_source == "Fermer la vanne avant le démarrage."


def test_quiz_generation_maps_groq_tpm_errors_to_actionable_message():
    response = httpx.Response(
        413,
        json={
            "error": {
                "message": (
                    "Request too large for model in organization on tokens per minute: "
                    "Limit 8000, Requested 8157"
                )
            }
        },
        request=httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions"),
    )

    with pytest.raises(HTTPException) as error:
        quiz_generation._parse_groq_response(response)

    assert error.value.status_code == 503
    assert "quota Groq de tokens par minute" in error.value.detail


def test_quiz_generation_retrieves_relevant_chunks_from_large_module():
    course = SimpleNamespace(id="course-1", titre="Cours")
    unrelated_text = (
        "Le suivi commercial compare les ventes, les marges et les besoins des clients chaque trimestre. "
        * 100
    )
    target_text = (
        "La consignation électrique impose de couper l’alimentation, verrouiller l’équipement "
        "et vérifier l’absence de tension. "
        * 20
    )
    lesson_unrelated = SimpleNamespace(
        id="lesson-commercial",
        titre="Suivi commercial",
        ordre=1,
        parent_id=None,
        contenu_texte=unrelated_text,
        sous_chapitres=[],
    )
    lesson_target = SimpleNamespace(
        id="lesson-lockout",
        titre="Consignation électrique",
        ordre=2,
        parent_id=None,
        contenu_texte=target_text,
        sous_chapitres=[],
    )
    module = SimpleNamespace(
        id="module-1",
        titre="Module de formation",
        contenu_texte="Présentation générale des objectifs pédagogiques de la formation.",
        lecons=[lesson_unrelated, lesson_target],
    )

    context = build_module_quiz_context(
        course,
        module,
        retrieval_query="consignation électrique absence tension",
        question_count=2,
    )
    retrieved_text = " ".join(source["text"] for source in context["sources"])

    assert len(retrieved_text) <= 4_800
    assert len(retrieved_text) < len(unrelated_text) + len(target_text)
    assert "absence de tension" in retrieved_text
    assert any(source["id"].startswith("lesson-lockout") for source in context["sources"])


def test_quiz_generation_keeps_large_source_text_within_context_budget():
    course = SimpleNamespace(id="course-1", titre="Cours")
    source_text = (
        "La procédure vérifie les éléments du système et confirme les étapes avant la reprise. "
        * 1_000
    )
    module = SimpleNamespace(
        id="module-1",
        titre="Module",
        contenu_texte=source_text,
        lecons=[],
    )

    context = build_module_quiz_context(course, module)
    retrieved_text = "".join(source["text"] for source in context["sources"])

    assert len(retrieved_text) <= MAX_QUIZ_CONTEXT_CHARACTERS
    assert len(retrieved_text) < len(source_text)


def test_survey_create_update_publish_and_delete_are_persisted(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    survey_payload = _survey_payload()
    survey_payload["settings"]["allowSurveyEditingAfterPublication"] = True
    survey_payload["settings"]["managerCreation"] = {
        "classification": {
            "processusId": "test-gpao-processus",
            "ligneId": "",
            "planId": "",
            "fonctionId": "",
            "libelles": {
                "processus": "Développement",
                "ligne": "",
                "plan": "",
                "fonction": "",
            },
        }
    }
    created = assessment_client.post("/api/surveys", json=survey_payload)
    assert created.status_code == 201
    survey = created.json()
    assert survey["settings"]["category"] == "Développement"
    assert survey["questions"][0]["matrixColumns"][2]["label"] == "Très satisfaisant"

    listed = assessment_client.get("/api/surveys")
    assert [item["id"] for item in listed.json()] == [survey["id"]]
    mine = assessment_client.get("/api/surveys/mes")
    assert mine.status_code == 200
    assert [item["id"] for item in mine.json()] == [survey["id"]]

    updated_payload = _survey_payload()
    updated_payload["settings"]["allowSurveyEditingAfterPublication"] = True
    updated_payload["settings"]["managerCreation"] = survey_payload["settings"]["managerCreation"]
    updated_payload["settings"]["responseLimit"] = 50
    updated = assessment_client.put(f"/api/surveys/{survey['id']}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["settings"]["responseLimit"] == 50
    assert updated.json()["settings"]["category"] == "Développement"

    published = assessment_client.post(f"/api/surveys/{survey['id']}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"

    updated_payload["settings"]["title"] = "Retour formation mis à jour"
    updated_payload["questions"][0]["title"] = "Question mise à jour après publication"
    updated = assessment_client.put(
        f"/api/surveys/{survey['id']}",
        json=updated_payload,
    )
    assert updated.status_code == 200
    assert updated.json()["statut"] == "PUBLIE"
    assert updated.json()["settings"]["title"] == "Retour formation mis à jour"

    updated_messages = assessment_client.put(
        f"/api/surveys/{survey['id']}/messages",
        json={
            "welcomeMessage": "<p>Bienvenue mise à jour.</p>",
            "completionMessage": "<p>Merci mise à jour.</p>",
        },
    )
    assert updated_messages.status_code == 200
    assert updated_messages.json()["statut"] == "PUBLIE"
    assert updated_messages.json()["settings"]["welcomeMessage"] == (
        "<p>Bienvenue mise à jour.</p>"
    )
    assert updated_messages.json()["settings"]["completionMessage"] == (
        "<p>Merci mise à jour.</p>"
    )

    learner_token = {**_roles("apprenant"), "sub": "test-learner-subject"}
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    participant_view = assessment_client.get(
        f"/api/surveys/{survey['id']}/questionnaire"
    )
    assert participant_view.status_code == 200
    assert participant_view.json()["survey"]["settings"]["title"] == "Retour formation mis à jour"
    assert participant_view.json()["survey"]["settings"]["category"] == "Développement"
    assert participant_view.json()["survey"]["settings"]["welcomeMessage"] == (
        "<p>Bienvenue mise à jour.</p>"
    )
    assert participant_view.json()["survey"]["settings"]["completionMessage"] == (
        "<p>Merci mise à jour.</p>"
    )
    assert participant_view.json()["survey"]["questions"][0]["title"] == (
        "Question mise à jour après publication"
    )
    assert participant_view.json()["answers"] is None
    published_surveys = assessment_client.get("/api/surveys/publies")
    assert published_surveys.status_code == 200
    assert published_surveys.json()[0]["category"] == "Développement"

    answers = {"s-q-1": {"row-1": "col-1", "row-2": "col-2"}}
    first_submission = assessment_client.post(
        f"/api/surveys/{survey['id']}/responses",
        json={"answers": answers},
    )
    assert first_submission.status_code == 200
    refreshed_surveys = assessment_client.get("/api/surveys/publies")
    assert refreshed_surveys.status_code == 200
    assert refreshed_surveys.json()[0]["completed"] is True
    assert refreshed_surveys.json()[0]["canRespond"] is False
    second_submission = assessment_client.post(
        f"/api/surveys/{survey['id']}/responses",
        json={"answers": {"s-q-1": {"row-1": "col-3", "row-2": "col-3"}}},
    )
    assert second_submission.status_code == 409

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    exported = assessment_client.get(f"/api/surveys/{survey['id']}/responses/export")
    assert exported.status_code == 200
    anonymous_response = exported.json()["responses"][0]
    assert exported.json()["responseMode"] == "ANONYMOUS"
    assert anonymous_response["name"] is None
    assert anonymous_response["matricule"] is None
    assert anonymous_response["ipAddress"] == "testclient"
    assert anonymous_response["startedAt"] is not None
    assert anonymous_response["submittedAt"] is not None
    assert anonymous_response["answers"]["s-q-1"] == (
        "Contenu: À améliorer; Exercices: Satisfaisant"
    )
    cannot_delete_published = assessment_client.delete(f"/api/surveys/{survey['id']}")
    assert cannot_delete_published.status_code == 409


def test_identified_survey_export_includes_identity_and_timing(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    payload = _survey_payload()
    payload["settings"]["responseMode"] = "IDENTIFIED"
    survey = assessment_client.post("/api/surveys", json=payload).json()
    assert assessment_client.post(f"/api/surveys/{survey['id']}/publier").status_code == 200

    app.dependency_overrides[dependencies.decode_access_token] = lambda: {
        **_roles("apprenant"),
        "sub": "test-learner-subject",
    }
    started_at = (datetime.now(timezone.utc) - timedelta(minutes=3)).isoformat()
    submitted = assessment_client.post(
        f"/api/surveys/{survey['id']}/responses",
        json={
            "startedAt": started_at,
            "answers": {"s-q-1": {"row-1": "col-1", "row-2": "col-2"}},
        },
    )
    assert submitted.status_code == 200

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    exported = assessment_client.get(f"/api/surveys/{survey['id']}/responses/export")
    assert exported.status_code == 200
    response = exported.json()["responses"][0]
    assert exported.json()["responseMode"] == "IDENTIFIED"
    assert response["name"] == "Learner"
    assert response["matricule"] == "test-matricule"
    assert response["ipAddress"] == "testclient"
    assert response["durationSeconds"] >= 179


def test_published_survey_cannot_be_edited_when_setting_is_disabled(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    survey_id = created.json()["id"]
    published = assessment_client.post(f"/api/surveys/{survey_id}/publier")
    assert published.status_code == 200

    payload = _survey_payload()
    payload["settings"]["title"] = "Modification non autorisée"
    response = assessment_client.put(f"/api/surveys/{survey_id}", json=payload)
    messages = assessment_client.put(
        f"/api/surveys/{survey_id}/messages",
        json={"welcomeMessage": "Bienvenue.", "completionMessage": "Merci."},
    )

    assert response.status_code == 409
    assert messages.status_code == 200
    assert messages.json()["settings"]["welcomeMessage"] == "Bienvenue."


def test_published_survey_cannot_be_edited_when_setting_is_disabled(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    survey_id = created.json()["id"]
    published = assessment_client.post(f"/api/surveys/{survey_id}/publier")
    assert published.status_code == 200

    payload = _survey_payload()
    payload["settings"]["title"] = "Modification non autorisée"
    response = assessment_client.put(f"/api/surveys/{survey_id}", json=payload)

    assert response.status_code == 409


def test_survey_hierarchy_persists_groups_questions_and_order(
    assessment_client: TestClient,
):
    payload = _survey_payload()
    first_question = payload["questions"][0]
    second_question = {
        **first_question,
        "id": "s-q-2",
        "type": "SHORT_TEXT",
        "title": "Votre suggestion",
        "matrixRows": [],
        "matrixColumns": [],
    }
    payload["questions"] = [first_question, second_question]
    payload["groups"] = [
        {
            "id": "group-intro",
            "titre": "Participation",
            "description": "",
            "ordre": 0,
            "questions": [first_question],
        },
        {
            "id": "group-feedback",
            "titre": "Votre avis",
            "description": "Vos retours",
            "ordre": 1,
            "questions": [second_question],
        },
    ]

    created = assessment_client.post("/api/surveys", json=payload)
    assert created.status_code == 201
    survey = created.json()
    assert [group["titre"] for group in survey["groups"]] == ["Participation", "Votre avis"]
    assert [question["id"] for question in survey["questions"]] == ["s-q-1", "s-q-2"]

    reordered = assessment_client.put(
        f"/api/surveys/{survey['id']}/groups/order",
        json={"group_ids": ["group-feedback", "group-intro"]},
    )
    assert reordered.status_code == 200
    listed = assessment_client.get(f"/api/surveys/{survey['id']}/groups")
    assert [group["id"] for group in listed.json()] == ["group-feedback", "group-intro"]

    updated_group = assessment_client.put(
        f"/api/surveys/{survey['id']}/groups/group-intro",
        json={"titre": "Introduction", "description": "Contexte"},
    )
    assert updated_group.status_code == 200
    assert updated_group.json()["titre"] == "Introduction"

    created_group = assessment_client.post(
        f"/api/surveys/{survey['id']}/groups",
        json={"titre": "À supprimer", "description": ""},
    )
    assert created_group.status_code == 201
    assert assessment_client.delete(
        f"/api/surveys/{survey['id']}/groups/{created_group.json()['id']}"
    ).status_code == 204

    third_question = {**second_question, "id": "s-q-3", "title": "Nouvelle question"}
    created_question = assessment_client.post(
        f"/api/surveys/{survey['id']}/groups/group-intro/questions",
        json=third_question,
    )
    assert created_question.status_code == 201
    third_question["title"] = "Question modifiée"
    updated_question = assessment_client.put(
        f"/api/surveys/{survey['id']}/groups/group-intro/questions/s-q-3",
        json=third_question,
    )
    assert updated_question.status_code == 200
    assert updated_question.json()["title"] == "Question modifiée"
    assert assessment_client.delete(
        f"/api/surveys/{survey['id']}/groups/group-intro/questions/s-q-3"
    ).status_code == 204

    duplicated_question = assessment_client.post(
        f"/api/surveys/{survey['id']}/groups/group-feedback/questions/s-q-2/dupliquer",
        json={},
    )
    assert duplicated_question.status_code == 201
    assert duplicated_question.json()["id"].startswith("Q")

    duplicated_group = assessment_client.post(
        f"/api/surveys/{survey['id']}/groups/group-feedback/dupliquer",
        json={},
    )
    assert duplicated_group.status_code == 201
    assert duplicated_group.json()["id"] not in {"group-feedback", "group-intro"}
    assert duplicated_group.json()["questions"][0]["id"] != "s-q-2"

    refreshed = assessment_client.get("/api/surveys").json()
    saved = next(item for item in refreshed if item["id"] == survey["id"])
    assert len(saved["groups"]) == 3
    assert len({question["id"] for question in saved["questions"]}) == 4


def test_survey_requires_submission_before_admin_validation(assessment_client: TestClient):
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    survey_id = created.json()["id"]

    manager_publish = assessment_client.post(f"/api/surveys/{survey_id}/publier")
    assert manager_publish.status_code == 400

    submitted = assessment_client.post(f"/api/surveys/{survey_id}/soumettre-validation")
    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/surveys/{survey_id}/valider")
    assert validated.status_code == 200
    assert validated.json()["statut"] == "VALIDE_N1"


def test_survey_correction_can_be_requested_and_resubmitted(assessment_client: TestClient):
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    survey_id = created.json()["id"]
    submitted = assessment_client.post(f"/api/surveys/{survey_id}/soumettre-validation")
    assert submitted.status_code == 200
    forbidden = assessment_client.post(
        f"/api/surveys/{survey_id}/demander-correction",
        json={"commentaire": "Commentaire réservé à l’administration."},
    )
    assert forbidden.status_code == 403

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    correction = assessment_client.post(
        f"/api/surveys/{survey_id}/demander-correction",
        json={"commentaire": "Préciser la période concernée."},
    )
    assert correction.status_code == 200
    assert correction.json()["statut"] == "CORRECTION_REQUISE"
    assert correction.json()["commentaire_correction"] == "Préciser la période concernée."

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    listed = assessment_client.get("/api/surveys")
    assert listed.status_code == 200
    assert listed.json()[0]["commentaire_correction"] == "Préciser la période concernée."

    updated_payload = _survey_payload()
    updated_payload["settings"]["title"] = "Retour formation révisé"
    updated = assessment_client.put(f"/api/surveys/{survey_id}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["statut"] == "BROUILLON"
    assert updated.json()["commentaire_correction"] == "Préciser la période concernée."

    resubmitted = assessment_client.post(f"/api/surveys/{survey_id}/soumettre-validation")
    assert resubmitted.status_code == 200
    assert resubmitted.json()["statut"] == "SOUMIS_N1"
    assert resubmitted.json()["commentaire_correction"] is None


def test_submitted_survey_cannot_be_deleted(assessment_client: TestClient):
    created = assessment_client.post("/api/surveys", json=_survey_payload()).json()
    submitted = assessment_client.post(
        f"/api/surveys/{created['id']}/soumettre-validation"
    )
    assert submitted.status_code == 200

    cannot_delete = assessment_client.delete(f"/api/surveys/{created['id']}")
    assert cannot_delete.status_code == 409


def test_admin_can_load_lists_and_create_assessment_content(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")

    assert assessment_client.get("/api/courses").status_code == 200
    assert assessment_client.get("/api/quizzes").status_code == 200
    assert assessment_client.get("/api/surveys").status_code == 200
    assert assessment_client.post("/api/quizzes", json=_quiz_payload()).status_code == 201
    assert assessment_client.post("/api/surveys", json=_survey_payload()).status_code == 201


def test_test_creation_requires_plpf_only_for_production_and_lists_saved_drafts(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/tests", json=_test_payload())

    assert created.status_code == 201, created.text
    test = created.json()
    assert test["statut"] == "BROUILLON"
    assert test["type_test"] == "COGNITIF"
    assert test["processus_label"] == "Test"
    assert test["ligne_label"] == "Ligne test"
    assert test["plan_label"] == "Plan test"
    assert test["fonction_label"] == "Fonction test"
    assert test["questions"][0]["correctOptionIds"] == ["b"]

    listed = assessment_client.get("/api/tests")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [test["id"]]
    mine = assessment_client.get("/api/tests/mes")
    assert mine.status_code == 200
    assert [item["id"] for item in mine.json()] == [test["id"]]

    no_lpf = _test_payload()
    for field in ("ligne_id", "plan_id", "fonction_id"):
        no_lpf.pop(field)
    non_production = assessment_client.post("/api/tests", json=no_lpf)
    assert non_production.status_code == 201, non_production.text
    assert non_production.json()["ligne_id"] is None
    assert non_production.json()["plan_id"] is None
    assert non_production.json()["fonction_id"] is None

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    production_without_function = _test_payload()
    production_without_function.update(
        {
            "processus_id": "test-gpao-production",
            "ligne_id": "test-gpao-production-line-other",
            "plan_id": "test-gpao-production-plan",
        }
    )
    production_without_function.pop("fonction_id")
    response = assessment_client.post("/api/tests", json=production_without_function)
    assert response.status_code == 201, response.text
    assert response.json()["fonction_id"] is None

    production_without_lpf = _test_payload()
    production_without_lpf["processus_id"] = "test-gpao-production"
    for field in ("ligne_id", "plan_id", "fonction_id"):
        production_without_lpf.pop(field)
    response = assessment_client.post("/api/tests", json=production_without_lpf)
    assert response.status_code == 422


def test_test_draft_can_be_deleted(assessment_client: TestClient):
    created = assessment_client.post("/api/tests", json=_test_payload())
    assert created.status_code == 201

    deleted = assessment_client.delete(f"/api/tests/{created.json()['id']}")

    assert deleted.status_code == 204


def test_test_requires_validation_before_scheduled_or_immediate_publication(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/tests", json=_test_payload())
    assert created.status_code == 201
    test_id = created.json()["id"]

    invalid_schedule = assessment_client.put(
        f"/api/tests/{test_id}/planification",
        json={"date_publication_prevue": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()},
    )
    assert invalid_schedule.status_code == 400

    submitted = assessment_client.post(f"/api/tests/{test_id}/soumettre-validation")
    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/tests/{test_id}/valider")
    assert validated.status_code == 200
    assert validated.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    publication = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    scheduled = assessment_client.put(
        f"/api/tests/{test_id}/planification",
        json={"date_publication_prevue": publication},
    )
    assert scheduled.status_code == 200
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["date_publication_prevue"] is not None

    published = assessment_client.post(f"/api/tests/{test_id}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"
    assert published.json()["publie_le"] is not None


def test_survey_is_validated_on_creation_and_can_be_scheduled(assessment_client: TestClient):
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    assert created.status_code == 201
    assert created.json()["statut"] == "VALIDE_N1"
    survey_id = created.json()["id"]

    edited_payload = _survey_payload()
    edited_payload["settings"]["title"] = "Sondage validé modifié"
    edited = assessment_client.put(f"/api/surveys/{survey_id}", json=edited_payload)
    assert edited.status_code == 200
    assert edited.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    scheduled = assessment_client.put(
        f"/api/surveys/{survey_id}/planification",
        json={
            "date_publication_prevue": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat(),
            "date_fin_publication": (
                datetime.now(timezone.utc) + timedelta(days=2)
            ).isoformat(),
            "assignedUserIds": ["survey-recipient"],
            "welcomeMessage": "Bienvenue.",
            "completionMessage": "Merci.",
            "responseMode": "IDENTIFIED",
            "allowSurveyEditingAfterPublication": True,
        },
    )
    assert scheduled.status_code == 200
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["date_publication_prevue"] is not None
    assert scheduled.json()["settings"]["managerCreation"]["assignation"] == {
        "userIds": ["survey-recipient"],
        "groupIds": [],
        "allUsers": False,
        "excludedUserIds": [],
    }
    assert scheduled.json()["settings"]["availableUntil"] is not None
    assert scheduled.json()["settings"]["welcomeMessage"] == "Bienvenue."
    assert scheduled.json()["settings"]["completionMessage"] == "Merci."
    assert scheduled.json()["settings"]["responseMode"] == "IDENTIFIED"
    assert scheduled.json()["settings"]["allowSurveyEditingAfterPublication"] is True


def test_manager_can_access_and_submit_a_survey_assigned_to_them(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    assert created.status_code == 201
    survey_id = created.json()["id"]

    scheduled = assessment_client.put(
        f"/api/surveys/{survey_id}/planification",
        json={
            "date_publication_prevue": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat(),
            "assignedUserIds": ["test-manager"],
        },
    )
    assert scheduled.status_code == 200
    published = assessment_client.post(f"/api/surveys/{survey_id}/publier")
    assert published.status_code == 200

    assigned = assessment_client.get("/api/surveys/publies")
    assert assigned.status_code == 200
    assert [survey["id"] for survey in assigned.json()] == [survey_id]
    questionnaire = assessment_client.get(
        f"/api/surveys/{survey_id}/questionnaire"
    )
    assert questionnaire.status_code == 200
    submitted = assessment_client.post(
        f"/api/surveys/{survey_id}/responses",
        json={"answers": {"s-q-1": {"row-1": "col-1", "row-2": "col-2"}}},
    )
    assert submitted.status_code == 200

    unassigned_manager = {**_roles("manager"), "sub": "test-learner-subject"}
    app.dependency_overrides[dependencies.decode_access_token] = lambda: unassigned_manager
    not_assigned = assessment_client.get("/api/surveys/publies")
    assert not_assigned.status_code == 200
    assert not_assigned.json() == []


def test_survey_matricule_import_returns_matches_missing_values_and_duplicates(
    assessment_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    app.dependency_overrides[obtenir_session_gpao_optionnelle] = lambda: object()
    queried: list[list[str]] = []

    def compare(_session: object, matricules: list[str]) -> list[dict[str, str]]:
        queried.append(matricules)
        return [{"id": "00123", "matricule": "00123", "nom": "Ada Martin"}]

    monkeypatch.setattr(surveys_router, "comparer_matricules_en_base", compare)
    response = assessment_client.post(
        "/api/surveys/verification-matricules",
        files={"file": ("liste.txt", b"00123\n00123\n00999\n", "text/plain")},
    )

    assert response.status_code == 200
    assert queried == [["00123", "00999"]]
    assert response.json() == {
        "total_fichier": 2,
        "presents": ["00123"],
        "absents": ["00999"],
        "doublons_fichier": ["00123"],
        "ambigus": [],
        "matching_users": [{"id": "00123", "matricule": "00123", "nom": "Ada Martin"}],
        "resume": {"presents": 1, "absents": 1},
    }


def test_survey_remains_independent_from_courses(assessment_client: TestClient):
    token = _roles("manager")
    token["preferred_username"] = "test-manager"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token

    course_response = assessment_client.post(
        "/api/courses/",
        json={"processus_id": "test-processus", "titre": "Cours de test"},
    )
    assert course_response.status_code == 201
    course_id = course_response.json()["id"]

    payload = _survey_payload()
    payload["settings"]["courseId"] = course_id
    created = assessment_client.post("/api/surveys", json=payload)

    assert created.status_code == 201
    assert created.json()["cours_id"] is None
    assert "courseId" not in created.json()["settings"]

    listed = assessment_client.get("/api/surveys")
    saved_survey = next(item for item in listed.json() if item["id"] == created.json()["id"])
    assert saved_survey["cours_id"] is None
    assert "courseId" not in saved_survey["settings"]

    invalid_payload = _survey_payload()
    invalid_payload["settings"]["courseId"] = "missing-course"
    invalid = assessment_client.post("/api/surveys", json=invalid_payload)
    assert invalid.status_code == 201
    assert invalid.json()["cours_id"] is None
    assert "courseId" not in invalid.json()["settings"]


def test_survey_rejects_invalid_matrix_and_date_range(assessment_client: TestClient):
    payload = _survey_payload()
    payload["questions"][0]["matrixRows"] = [{"id": "only-row", "label": "Une ligne"}]
    response = assessment_client.post("/api/surveys", json=payload)
    assert response.status_code == 422

    payload = _survey_payload()
    payload["settings"]["availableFrom"] = "2026-10-10T12:00"
    payload["settings"]["availableUntil"] = "2026-10-09T12:00"
    response = assessment_client.post("/api/surveys", json=payload)
    assert response.status_code == 422


def test_survey_accepts_all_question_types_in_the_builder_catalog(
    assessment_client: TestClient,
):
    question_types = [
        "SINGLE_CHOICE",
        "DROPDOWN",
        "SINGLE_CHOICE_COMMENT",
        "YES_NO",
        "FIVE_RADIO",
        "GENDER",
        "MULTIPLE_CHOICE",
        "MULTIPLE_CHOICE_COMMENT",
        "SHORT_TEXT",
        "LONG_TEXT",
        "MULTIPLE_SHORT_TEXT",
        "VERY_LONG_TEXT",
        "NUMERIC",
        "DATETIME",
        "FILE_UPLOAD",
        "MULTIPLE_NUMERIC",
        "MATRIX",
        "RANKING",
        "MATRIX_5_RADIO",
        "MATRIX_10_RADIO",
        "MATRIX_INCREASE_NOCHANGE_DECREASE",
        "MATRIX_YES_NO_NA",
        "MATRIX_NUMBERS",
        "MATRIX_TEXTS",
        "MATRIX_DOUBLE_SCALE",
        "MATRIX_BY_COLUMN",
        "TEXT_DISPLAY",
        "LANGUAGE_CHANGE",
        "EQUATION",
    ]
    questions = []
    for index, question_type in enumerate(question_types, start=1):
        question = {
            "id": f"catalog-{index}",
            "type": question_type,
            "title": f"Question {index}",
            "options": [
                {"id": f"option-{index}-1", "label": "Option 1"},
                {"id": f"option-{index}-2", "label": "Option 2"},
            ],
        }
        if question_type == "FIVE_RADIO":
            question["options"] = [
                {"id": f"option-{index}-{value}", "label": str(value)}
                for value in range(1, 6)
            ]
        if question_type in {
            "MATRIX",
            "MATRIX_5_RADIO",
            "MATRIX_10_RADIO",
            "MATRIX_INCREASE_NOCHANGE_DECREASE",
            "MATRIX_YES_NO_NA",
            "MATRIX_NUMBERS",
            "MATRIX_TEXTS",
            "MATRIX_DOUBLE_SCALE",
            "MATRIX_BY_COLUMN",
        }:
            question["matrixRows"] = [
                {"id": f"row-{index}-1", "label": "Ligne 1"},
                {"id": f"row-{index}-2", "label": "Ligne 2"},
            ]
            column_count = {
                "MATRIX_5_RADIO": 5,
                "MATRIX_10_RADIO": 10,
                "MATRIX_INCREASE_NOCHANGE_DECREASE": 3,
                "MATRIX_YES_NO_NA": 3,
                "MATRIX_DOUBLE_SCALE": 2,
            }.get(question_type, 0 if question_type in {"MATRIX_NUMBERS", "MATRIX_TEXTS"} else 2)
            question["matrixColumns"] = [
                {"id": f"column-{index}-{column}", "label": f"Colonne {column}"}
                for column in range(1, column_count + 1)
            ]
        if question_type in {"MULTIPLE_SHORT_TEXT", "MULTIPLE_NUMERIC"}:
            question["subQuestions"] = [
                {"id": f"field-{index}-1", "label": "Champ 1"},
                {"id": f"field-{index}-2", "label": "Champ 2"},
            ]
        if question_type == "NUMERIC":
            question["minimum"] = 0
            question["maximum"] = 100
        questions.append(question)

    payload = _survey_payload()
    payload["questions"] = questions
    response = assessment_client.post("/api/surveys", json=payload)

    assert response.status_code == 201
    assert [question["type"] for question in response.json()["questions"]] == question_types


def test_survey_manager_scope_filters_management_and_rejects_out_of_scope(
    assessment_client: TestClient,
):
    manager_token = _roles("manager")
    app.dependency_overrides[dependencies.decode_access_token] = lambda: manager_token

    outside_payload = _survey_payload()
    outside_payload["settings"]["managerCreation"]["classification"].update(
        {
            "processusId": "test-gpao-production",
            "ligneId": "test-gpao-production-line-other",
        }
    )
    rejected = assessment_client.post("/api/surveys", json=outside_payload)
    assert rejected.status_code == 403

    unclassified_payload = _survey_payload()
    del unclassified_payload["settings"]["managerCreation"]
    unclassified = assessment_client.post("/api/surveys", json=unclassified_payload)
    assert unclassified.status_code == 403

    inside_created = assessment_client.post(
        "/api/surveys", json=_survey_payload()
    )
    assert inside_created.status_code == 201
    inside_id = inside_created.json()["id"]

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    outside_created = assessment_client.post("/api/surveys", json=outside_payload)
    assert outside_created.status_code == 201
    outside_id = outside_created.json()["id"]
    assert len(assessment_client.get("/api/surveys").json()) == 2

    app.dependency_overrides[dependencies.decode_access_token] = lambda: manager_token
    outside_edit = _survey_payload()
    outside_edit["settings"]["managerCreation"]["classification"].update(
        {
            "processusId": "test-gpao-production",
            "ligneId": "test-gpao-production-line-other",
        }
    )
    assert assessment_client.put(
        f"/api/surveys/{inside_id}", json=outside_edit
    ).status_code == 403

    listed = assessment_client.get("/api/surveys")
    assert [survey["id"] for survey in listed.json()] == [inside_id]
    mine = assessment_client.get("/api/surveys/mes")
    assert [survey["id"] for survey in mine.json()] == [inside_id]
    assert (
        assessment_client.get(f"/api/surveys/{outside_id}/responses/results").status_code
        == 404
    )
    assert assessment_client.get(f"/api/surveys/{outside_id}/groups").status_code == 404

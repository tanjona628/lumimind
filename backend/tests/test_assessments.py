from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.main import app
from app.models.entities import User


@pytest.fixture
def assessment_client() -> Generator[TestClient, None, None]:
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
            )
        )
        session.commit()

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    token = _roles("manager")
    app.dependency_overrides[dependencies.decode_access_token] = lambda: token
    app.dependency_overrides[obtenir_session] = test_session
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


def _survey_payload() -> dict:
    return {
        "schemaVersion": "1.0",
        "standard": "LUMIMIND_ASSESSMENT_V1",
        "kind": "SURVEY",
        "settings": {
            "title": "Retour formation sécurité",
            "description": "Questionnaire anonyme.",
            "category": "Formation",
            "language": "fr",
            "access": "LINK",
            "responseMode": "ANONYMOUS",
            "oneResponsePerParticipant": True,
            "allowResponseEditing": False,
            "randomizeQuestions": False,
            "showProgressBar": True,
            "responseLimit": 100,
            "availableFrom": "",
            "availableUntil": "",
            "welcomeMessage": "Merci de participer.",
            "completionMessage": "Merci pour votre retour.",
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


def test_manager_persists_full_quiz_contract_and_learner_cannot_read_answer_key(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    response = assessment_client.post("/api/quizzes", json=_quiz_payload())

    assert response.status_code == 201
    quiz = response.json()
    assert quiz["settings"]["attemptsAllowed"] == 2
    assert quiz["document_id"] == "ged-document-outside-sql"
    assert quiz["questions"][0]["correctOptionIds"] == ["o-1"]

    updated_payload = _quiz_payload()
    updated_payload["settings"]["title"] = "Consignation — version mise à jour"
    updated = assessment_client.put(f"/api/quizzes/{quiz['id']}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["titre"] == "Consignation — version mise à jour"
    assert updated.json()["document_id"] == "ged-document-outside-sql"
    quiz = updated.json()

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("apprenant")
    draft_response = assessment_client.get(f"/api/quizzes/{quiz['id']}")
    assert draft_response.status_code == 404

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    publish_response = assessment_client.post(f"/api/quizzes/{quiz['id']}/publier")
    assert publish_response.status_code == 200
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("apprenant")
    learner_response = assessment_client.get(f"/api/quizzes/{quiz['id']}")

    assert learner_response.status_code == 200
    learner_question = learner_response.json()["questions"][0]
    assert "correctOptionIds" not in learner_question
    assert "correctAnswer" not in learner_question
    assert "feedbackCorrect" not in learner_question
    assert all("score" not in option for option in learner_question["options"])


def test_quiz_rejects_correct_answer_that_is_not_one_of_its_options(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["questions"][0]["correctOptionIds"] = ["not-an-option"]

    response = assessment_client.post("/api/quizzes", json=payload)

    assert response.status_code == 422
    assert "réponse correcte valide" in response.json()["detail"]


def test_quiz_generation_accepts_prepared_options_until_local_ai_is_connected(
    assessment_client: TestClient,
):
    response = assessment_client.post(
        "/api/quizzes/generer",
        json={
            "document_ids": ["ged-1", "ged-2"],
            "titre": "Quiz transversal",
            "nombre_questions": 8,
            "difficulte": "INTERMEDIAIRE",
            "type_question": "TEXTE_A_TROUS",
            "langue": "fr",
            "ton": "PEDAGOGIQUE",
            "explications": "DETAILLEES",
        },
    )

    assert response.status_code == 503
    assert "Aucun moteur IA local" in response.json()["detail"]


def test_survey_create_update_publish_and_delete_are_persisted(
    assessment_client: TestClient,
):
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    assert created.status_code == 201
    survey = created.json()
    assert survey["questions"][0]["matrixColumns"][2]["label"] == "Très satisfaisant"

    listed = assessment_client.get("/api/surveys")
    assert [item["id"] for item in listed.json()] == [survey["id"]]

    updated_payload = _survey_payload()
    updated_payload["settings"]["responseLimit"] = 50
    updated = assessment_client.put(f"/api/surveys/{survey['id']}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["settings"]["responseLimit"] == 50

    published = assessment_client.post(f"/api/surveys/{survey['id']}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"

    cannot_delete_published = assessment_client.delete(f"/api/surveys/{survey['id']}")
    assert cannot_delete_published.status_code == 409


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

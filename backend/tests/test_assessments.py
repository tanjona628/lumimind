from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
import httpx
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.main import app
from app.models.entities import Fonction, LigneProduction, Plan, Processus, User
from app.routers import quizzes as quizzes_router
from app.services.assessments import quiz_generation
from app.services.assessments.quiz_generation_context import (
    MAX_QUIZ_CONTEXT_CHARACTERS,
    build_module_quiz_context,
)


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
        session.add(
            LigneProduction(
                id="test-ligne",
                processus_id="test-processus",
                source_gpao_id="test-gpao-ligne",
                code="L1",
                libelle="Ligne test",
            )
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
            Fonction(
                id="test-fonction",
                plan_id="test-plan",
                source_gpao_id="test-gpao-fonction",
                code="F1",
                libelle="Fonction test",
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
            "courseId": "",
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
    response = assessment_client.post("/api/quizzes", json=_quiz_payload())

    assert response.status_code == 201
    quiz = response.json()
    assert quiz["settings"]["attemptsAllowed"] == 2
    assert "document_id" not in quiz
    assert "documentId" not in quiz["settings"]
    assert quiz["questions"][0]["correctOptionIds"] == ["o-1"]

    updated_payload = _quiz_payload()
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


def test_manager_can_submit_quiz_without_recipients(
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

    submitted = assessment_client.post(
        f"/api/quizzes/{created.json()['id']}/soumettre-validation"
    )

    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"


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


def test_last_question_can_be_removed_from_an_existing_quiz_draft(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    assert created.status_code == 201

    empty_payload = _quiz_payload()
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


def test_quiz_requires_submission_before_admin_validation(assessment_client: TestClient):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]

    manager_publish = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert manager_publish.status_code == 409

    submitted = assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation")
    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 200
    assert validated.json()["statut"] == "VALIDE_N1"
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"


def test_random_quiz_points_are_shared_and_learners_receive_a_score_out_of_20(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["settings"]["scoreMode"] = "RANDOM"
    second_question = dict(payload["questions"][0])
    second_question["id"] = "q-2"
    payload["questions"].append(second_question)
    created = assessment_client.post("/api/quizzes", json=payload)
    assert created.status_code == 201
    quiz_id = created.json()["id"]

    submitted = assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation")
    assert submitted.status_code == 200
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 200
    published = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert published.status_code == 200
    points = published.json()["settings"]["questionPoints"]
    assert set(points) == {"q-1", "q-2"}
    assert sum(points.values()) == pytest.approx(20)

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    available = assessment_client.get("/api/quizzes/publies")
    assert [quiz["id"] for quiz in available.json()] == [quiz_id]
    assert "correctOptionIds" not in available.json()[0]["questions"][0]

    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-1": "o-1", "q-2": "o-1"}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == 20

    retry = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-1": "o-1", "q-2": "o-1"}},
    )
    assert retry.status_code == 200
    assert retry.json()["note_sur_20"] == 20

    refreshed = assessment_client.get("/api/quizzes/publies")
    saved_quiz = next(quiz for quiz in refreshed.json() if quiz["id"] == quiz_id)
    assert saved_quiz["settings"]["attemptsUsed"] == 2
    assert saved_quiz["settings"]["lastAttempt"]["note_sur_20"] == 20


def test_quiz_schedule_requires_validation_and_is_saved(
    assessment_client: TestClient,
):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]
    submitted = assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation")
    assert submitted.status_code == 200
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 200

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    scheduled_date = datetime.now(timezone.utc) + timedelta(days=1)
    scheduled = assessment_client.put(
        f"/api/quizzes/{quiz_id}/planification",
        json={"date_publication_prevue": scheduled_date.isoformat()},
    )

    assert scheduled.status_code == 200
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["date_publication_prevue"] is not None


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
    submitted = assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation")
    assert submitted.status_code == 200

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 200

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
    assert (
        assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation").status_code
        == 200
    )
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    assert assessment_client.post(f"/api/quizzes/{quiz_id}/valider").status_code == 200
    assert assessment_client.post(f"/api/quizzes/{quiz_id}/publier").status_code == 200

    learner_token = _roles("apprenant")
    learner_token["sub"] = "test-learner-subject"
    app.dependency_overrides[dependencies.decode_access_token] = lambda: learner_token
    learner_quiz = assessment_client.get(f"/api/quizzes/{quiz_id}")
    assert learner_quiz.status_code == 200
    assert "correctMatrix" not in learner_quiz.json()["questions"][0]

    attempt = assessment_client.post(
        f"/api/quizzes/{quiz_id}/tentatives",
        json={"answers": {"q-matrix": {"row-a": "column-a", "row-b": "column-b"}}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["note_sur_20"] == 20


def test_quiz_draft_can_be_deleted_but_submitted_quiz_is_read_only(
    assessment_client: TestClient,
):
    draft = assessment_client.post("/api/quizzes", json=_quiz_payload()).json()
    deleted = assessment_client.delete(f"/api/quizzes/{draft['id']}")
    assert deleted.status_code == 204

    submitted = assessment_client.post("/api/quizzes", json=_quiz_payload()).json()
    submission = assessment_client.post(
        f"/api/quizzes/{submitted['id']}/soumettre-validation"
    )
    assert submission.status_code == 200

    cannot_delete = assessment_client.delete(f"/api/quizzes/{submitted['id']}")
    assert cannot_delete.status_code == 409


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


def test_quiz_rejects_correct_answer_that_is_not_one_of_its_options(
    assessment_client: TestClient,
):
    payload = _quiz_payload()
    payload["questions"][0]["correctOptionIds"] = ["not-an-option"]

    response = assessment_client.post("/api/quizzes", json=payload)

    assert response.status_code == 422
    assert "réponse correcte valide" in response.json()["detail"]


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
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    assert created.status_code == 201
    survey = created.json()
    assert survey["questions"][0]["matrixColumns"][2]["label"] == "Très satisfaisant"

    listed = assessment_client.get("/api/surveys")
    assert [item["id"] for item in listed.json()] == [survey["id"]]
    mine = assessment_client.get("/api/surveys/mes")
    assert mine.status_code == 200
    assert [item["id"] for item in mine.json()] == [survey["id"]]

    updated_payload = _survey_payload()
    updated_payload["settings"]["responseLimit"] = 50
    updated = assessment_client.put(f"/api/surveys/{survey['id']}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["settings"]["responseLimit"] == 50

    submitted = assessment_client.post(f"/api/surveys/{survey['id']}/soumettre-validation")
    assert submitted.status_code == 200
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    published = assessment_client.post(f"/api/surveys/{survey['id']}/valider")
    assert published.status_code == 200
    assert published.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    published = assessment_client.post(f"/api/surveys/{survey['id']}/publier")
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"
    cannot_delete_published = assessment_client.delete(f"/api/surveys/{survey['id']}")
    assert cannot_delete_published.status_code == 409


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


def test_survey_can_be_scheduled_after_admin_validation(assessment_client: TestClient):
    created = assessment_client.post("/api/surveys", json=_survey_payload())
    survey_id = created.json()["id"]
    submitted = assessment_client.post(f"/api/surveys/{survey_id}/soumettre-validation")
    assert submitted.status_code == 200

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/surveys/{survey_id}/valider")
    assert validated.status_code == 200
    assert validated.json()["statut"] == "VALIDE_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("manager")
    scheduled = assessment_client.put(
        f"/api/surveys/{survey_id}/planification",
        json={
            "date_publication_prevue": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat()
        },
    )
    assert scheduled.status_code == 200
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["date_publication_prevue"] is not None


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

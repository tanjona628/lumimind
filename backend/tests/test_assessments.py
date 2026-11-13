from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
import httpx
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.main import app
from app.models.entities import Fonction, LigneProduction, Plan, Processus, User
from app.services.assessments import quiz_generation
from app.services.assessments.quiz_generation_context import (
    MAX_QUIZ_CONTEXT_CHARACTERS,
    build_module_quiz_context,
)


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
    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("apprenant")
    learner_response = assessment_client.get(f"/api/quizzes/{quiz['id']}")

    assert learner_response.status_code == 200
    learner_question = learner_response.json()["questions"][0]
    assert "correctOptionIds" not in learner_question
    assert "correctAnswer" not in learner_question
    assert "feedbackCorrect" not in learner_question
    assert all("score" not in option for option in learner_question["options"])


def test_quiz_requires_submission_before_admin_validation(assessment_client: TestClient):
    created = assessment_client.post("/api/quizzes", json=_quiz_payload())
    quiz_id = created.json()["id"]

    manager_publish = assessment_client.post(f"/api/quizzes/{quiz_id}/publier")
    assert manager_publish.status_code == 403

    submitted = assessment_client.post(f"/api/quizzes/{quiz_id}/soumettre-validation")
    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"

    app.dependency_overrides[dependencies.decode_access_token] = lambda: _roles("admin")
    validated = assessment_client.post(f"/api/quizzes/{quiz_id}/valider")
    assert validated.status_code == 200
    assert validated.json()["statut"] == "PUBLIE"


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
    cannot_delete_linked_course = assessment_client.delete(f"/api/courses/{course_id}")
    assert cannot_delete_linked_course.status_code == 409
    assert "associé à un quiz" in cannot_delete_linked_course.json()["detail"]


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
    monkeypatch.setattr(quiz_generation.settings, "groq_model", "openai/gpt-oss-20b")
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
                "lignes_matrice": [],
                "colonnes_matrice": [],
                "reponse_correcte": "",
                "minimum": None,
                "maximum": None,
                "feedback_correct": "",
                "feedback_incorrect": "",
                "source_id": module_id,
                "extrait_source": "Le contrôle de pression précède la purge du circuit.",
            },
            {
                "type": "TRUE_FALSE",
                "titre": "La purge précède le contrôle de pression.",
                "description": "",
                "options": [
                    {"label": "Vrai", "correcte": False},
                    {"label": "Faux", "correcte": True},
                ],
                "lignes_matrice": [],
                "colonnes_matrice": [],
                "reponse_correcte": "",
                "minimum": None,
                "maximum": None,
                "feedback_correct": "",
                "feedback_incorrect": "",
                "source_id": module_id,
                "extrait_source": "Le contrôle de pression précède la purge du circuit.",
            },
        ]
    }

    def fake_groq_post(url, **kwargs):
        assert url == "https://api.groq.com/openai/v1/chat/completions"
        assert kwargs["headers"]["Authorization"].startswith("Bearer ")
        request = kwargs["json"]
        assert request["model"] == "openai/gpt-oss-20b"
        assert request["stream"] is False
        assert request["max_completion_tokens"] == 3072
        assert "max_tokens" not in request
        assert request["reasoning_effort"] == "low"
        assert request["response_format"]["type"] == "json_schema"
        assert request["response_format"]["json_schema"]["strict"] is True
        assert "provider" not in request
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
                "model": "openai/gpt-oss-20b",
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


def test_quiz_generation_rejects_oversized_text_instead_of_truncating():
    course = SimpleNamespace(id="course-1", titre="Cours")
    module = SimpleNamespace(
        id="module-1",
        titre="Module",
        contenu_texte="x" * (MAX_QUIZ_CONTEXT_CHARACTERS + 1),
        lecons=[],
    )

    with pytest.raises(HTTPException) as error:
        build_module_quiz_context(course, module)

    assert error.value.status_code == 422
    assert "dépasse la limite" in error.value.detail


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

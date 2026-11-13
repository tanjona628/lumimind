from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.main import app
from app.models.entities import Notification, Processus, Role, User, UserRole
from app.services.integrations.ged_catalog import _documents, _lock


@pytest.fixture
def approval_client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    with _lock:
        _documents.clear()
        _documents["ged-document-1"] = {
            "id": "ged-document-1",
            "titre": "Procédure de sécurité",
            "description": "Consignation machine",
            "archived": False,
            "current_version": 1,
            "versions": [{"number": 1, "filename": "procedure.pdf"}],
        }
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_sessions() as session:
        manager = User(
            id="manager-40053",
            keycloak_subject="manager-sub",
            nom="Manager",
            prenom="Mina",
            email="manager@example.test",
            matricule="40053",
        )
        validator = User(
            id="validator-40059",
            keycloak_subject="validator-sub",
            nom="Validateur",
            prenom="Victor",
            email="validator@example.test",
            matricule="40059",
        )
        other_validator = User(
            id="validator-other",
            keycloak_subject="other-sub",
            nom="Autre",
            email="other@example.test",
            matricule="40060",
        )
        manager_role = Role(code="manager")
        validator_role = Role(code="validateur")
        session.add_all([manager, validator, other_validator, manager_role, validator_role])
        session.flush()
        session.add_all([
            UserRole(user_id=manager.id, role_id=manager_role.id),
            UserRole(user_id=validator.id, role_id=validator_role.id),
            UserRole(user_id=other_validator.id, role_id=validator_role.id),
            Processus(
                id="QUALITE",
                source_gpao_id="source-process-1",
                code="QUALITE",
                libelle="Qualité",
            ),
        ])
        session.commit()

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    current_subject = {"sub": "manager-sub"}
    current_roles = {"roles": ["manager"]}

    def token_payload() -> dict:
        return {
            "sub": current_subject["sub"],
            "resource_access": {
                settings.keycloak_client_id: {"roles": current_roles["roles"]}
            },
        }

    app.dependency_overrides[dependencies.decode_access_token] = token_payload
    app.dependency_overrides[obtenir_session] = test_session
    with TestClient(app) as client:
        client.current_subject = current_subject
        client.current_roles = current_roles
        client.test_sessions = test_sessions
        yield client
    app.dependency_overrides.clear()
    with _lock:
        _documents.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _create_course(client: TestClient) -> str:
    response = client.post(
        "/api/courses",
        json={
            "processus_id": "QUALITE",
            "titre": "Formation sécurité",
            "description": "Description",
            "objectifs": "Objectifs",
        },
    )
    assert response.status_code == 201, response.text
    course_id = response.json()["id"]
    lesson_response = client.post(
        f"/api/courses/{course_id}/lessons",
        json={
            "cours_id": course_id,
            "titre": "Section 1",
            "ordre": 1,
            "contenu_texte": "Contenu à relire",
        },
    )
    assert lesson_response.status_code == 201, lesson_response.text
    return course_id


def _use_identity(client: TestClient, subject: str, *roles: str) -> None:
    client.current_subject["sub"] = subject
    client.current_roles["roles"] = list(roles)


def test_atomic_course_submission_saves_sections_and_does_not_leave_draft_on_error(
    approval_client: TestClient,
):
    invalid = approval_client.post(
        "/api/courses/soumettre",
        json={
            "processus_id": "QUALITE",
            "titre": "Cours non soumis",
            "matricule_validateur": "99999",
        },
    )
    assert invalid.status_code == 422
    assert approval_client.get("/api/courses/my-courses").json() == []

    submitted = approval_client.post(
        "/api/courses/soumettre",
        json={
            "processus_id": "QUALITE",
            "titre": "Cours intégré",
            "description": "Contenu complet",
            "matricule_validateur": "40059",
            "document_ids": ["ged-document-1"],
            "lecons": [
                {
                    "titre": "Introduction",
                    "ordre": 1,
                    "contenu_texte": "Section à évaluer",
                    "duree_estimee": 15,
                }
            ],
        },
    )
    assert submitted.status_code == 201, submitted.text
    assert submitted.json()["statut"] == "SOUMIS_N1"
    assert submitted.json()["lecons"][0]["titre"] == "Introduction"
    _use_identity(approval_client, "validator-sub", "validateur")
    pending = approval_client.get("/api/courses/validations/en-attente")
    assert pending.json()[0]["documents"][0]["nom_fichier"] == "procedure.pdf"


def test_new_course_submission_persists_selected_matricule_access_atomically(
    approval_client: TestClient,
):
    invalid = approval_client.post(
        "/api/courses/soumettre",
        json={
            "processus_id": "QUALITE",
            "titre": "Cours avec sélection invalide",
            "matricule_validateur": "40059",
            "matricules_autorises": ["40060", "99999"],
        },
    )
    assert invalid.status_code == 422
    assert approval_client.get("/api/courses/my-courses").json() == []

    submitted = approval_client.post(
        "/api/courses/soumettre",
        json={
            "processus_id": "QUALITE",
            "titre": "Cours avec accès préattribué",
            "matricule_validateur": "40059",
            "matricules_autorises": ["40060"],
        },
    )
    assert submitted.status_code == 201, submitted.text
    course_id = submitted.json()["id"]
    accesses = approval_client.get(f"/api/courses/{course_id}/autorisations")
    assert accesses.status_code == 200
    assert [access["matricule"] for access in accesses.json()] == ["40060"]


def test_course_requires_assigned_validator_then_is_published_only_by_manager(
    approval_client: TestClient,
):
    course_id = _create_course(approval_client)

    invalid_validator = approval_client.get("/api/courses/validateurs/99999")
    assert invalid_validator.status_code == 422
    self_validator = approval_client.get("/api/courses/validateurs/40053")
    assert self_validator.status_code == 422
    valid_validator = approval_client.get("/api/courses/validateurs/40059")
    assert valid_validator.status_code == 200

    submitted = approval_client.post(
        f"/api/courses/{course_id}/soumettre",
        json={"matricule_validateur": "40059"},
    )
    assert submitted.status_code == 200
    assert submitted.json()["statut"] == "SOUMIS_N1"

    _use_identity(approval_client, "validator-sub", "validateur")
    pending = approval_client.get("/api/courses/validations/en-attente")
    assert [course["id"] for course in pending.json()] == [course_id]
    assert pending.json()[0]["lecons"][0]["contenu_texte"] == "Contenu à relire"

    _use_identity(approval_client, "other-sub", "validateur")
    not_assigned = approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": "VALIDER"},
    )
    assert not_assigned.status_code == 409

    _use_identity(approval_client, "validator-sub", "validateur")
    approved = approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": "VALIDER"},
    )
    assert approved.status_code == 200
    assert approved.json()["statut"] == "VALIDE_N1"

    _use_identity(approval_client, "manager-sub", "manager")
    history = approval_client.get(f"/api/courses/{course_id}/historique")
    assert [event["statut"] for event in history.json()["historique"]] == [
        "SOUMIS_N1",
        "VALIDE_N1",
    ]
    assert history.json()["historique"][-1]["matricule_validateur"] == "40059"
    published = approval_client.post(f"/api/courses/{course_id}/publier", json={})
    assert published.status_code == 200
    assert published.json()["statut"] == "PUBLIE"

    _use_identity(approval_client, "learner-sub", "apprenant")
    visible_courses = approval_client.get("/api/courses")
    assert [course["id"] for course in visible_courses.json()] == [course_id]


@pytest.mark.parametrize(
    ("decision", "status", "comment"),
    [
        ("REFUSER", "REJETE_N1", "Motif obligatoire"),
        ("DEMANDER_MODIFICATIONS", "MODIFICATION_DEMANDEE", "Corriger la section"),
    ],
)
def test_rejection_and_modification_require_comment_and_allow_resubmission(
    approval_client: TestClient, decision: str, status: str, comment: str
):
    course_id = _create_course(approval_client)
    approval_client.post(
        f"/api/courses/{course_id}/soumettre",
        json={"matricule_validateur": "40059"},
    )
    _use_identity(approval_client, "validator-sub", "validateur")

    missing_comment = approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": decision},
    )
    assert missing_comment.status_code == 422
    rejected = approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": decision, "commentaire": comment},
    )
    assert rejected.status_code == 200
    assert rejected.json()["statut"] == status

    history_response = approval_client.get(f"/api/courses/{course_id}/historique")
    assert history_response.status_code == 403

    _use_identity(approval_client, "manager-sub", "manager")
    history_response = approval_client.get(f"/api/courses/{course_id}/historique")
    assert history_response.json()["historique"][-1]["commentaire"] == comment
    course = approval_client.get(f"/api/courses/{course_id}").json()
    updated = approval_client.put(
        f"/api/courses/{course_id}",
        json={"description": "Version corrigée"},
    )
    assert updated.status_code == 200
    updated_lesson = approval_client.put(
        f"/api/courses/{course_id}/lessons/{course['lecons'][0]['id']}",
        json={"contenu_texte": "Contenu corrigé"},
    )
    assert updated_lesson.status_code == 200
    resubmission = approval_client.post(
        f"/api/courses/{course_id}/soumettre",
        json={"matricule_validateur": "40060"},
    )
    assert resubmission.status_code == 200
    assert resubmission.json()["statut"] == "SOUMIS_N1"
    history = approval_client.get(f"/api/courses/{course_id}/historique").json()["historique"]
    assert history[0]["contenu_snapshot"]["sections"][0]["contenu_texte"] == "Contenu à relire"
    assert history[-1]["contenu_snapshot"]["description"] == "Version corrigée"
    _use_identity(approval_client, "validator-sub", "validateur")
    assert approval_client.get("/api/courses/validations/en-attente").json() == []
    old_validator_decision = approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": "VALIDER"},
    )
    assert old_validator_decision.status_code == 409
    _use_identity(approval_client, "other-sub", "validateur")
    new_validator_queue = approval_client.get("/api/courses/validations/en-attente")
    assert [course["id"] for course in new_validator_queue.json()] == [course_id]


def test_learner_cannot_read_course_pending_approval(approval_client: TestClient):
    course_id = _create_course(approval_client)
    approval_client.post(
        f"/api/courses/{course_id}/soumettre",
        json={"matricule_validateur": "40059"},
    )
    _use_identity(approval_client, "learner-sub", "apprenant")
    assert approval_client.get("/api/courses").json() == []
    assert approval_client.get(f"/api/courses/{course_id}").status_code == 404
    assert approval_client.get(f"/api/courses/{course_id}/lessons").status_code == 404


def test_notifications_are_persisted_for_submission_and_decision(approval_client: TestClient):
    course_id = _create_course(approval_client)
    approval_client.post(
        f"/api/courses/{course_id}/soumettre",
        json={"matricule_validateur": "40059"},
    )
    _use_identity(approval_client, "validator-sub", "validateur")
    approval_client.post(
        f"/api/courses/{course_id}/decision",
        json={"decision": "VALIDER"},
    )
    _use_identity(approval_client, "manager-sub", "manager")
    response = approval_client.get("/api/courses/notifications/miennes")
    assert {item["message"] for item in response.json()} == {
        "Votre cours a été validé.",
    }
    with approval_client.test_sessions() as session:
        messages = session.scalars(select(Notification.message).order_by(Notification.date_envoi)).all()
    assert set(messages) == {
        "Un nouveau cours nécessite votre validation.",
        "Votre cours a été validé.",
    }

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.base import Base, obtenir_session
from app.dependencies import get_roles
from app.main import app
from app.models.entities import Processus, User, UserRoleAssignment
from app.routers.courses.dependencies import current_user


@pytest.fixture
def reclamation_client() -> Generator[tuple[TestClient, dict, dict[str, User]], None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_sessions = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    with test_sessions() as session:
        users = {
            "learner": User(
                id="learner-id",
                keycloak_subject="learner-subject",
                nom="Learner",
                email="learner@example.test",
                matricule="learner-matricule",
            ),
            "other_learner": User(
                id="other-learner-id",
                keycloak_subject="other-learner-subject",
                nom="Other Learner",
                email="other@example.test",
                matricule="other-matricule",
            ),
            "manager": User(
                id="manager-id",
                keycloak_subject="manager-subject",
                nom="Manager",
                email="manager@example.test",
                matricule="manager-matricule",
            ),
            "admin": User(
                id="admin-id",
                keycloak_subject="admin-subject",
                nom="Admin",
                email="admin@example.test",
                matricule="admin-matricule",
            ),
        }
        session.add_all(users.values())
        process_in_scope = Processus(
            id="process-in-scope",
            source_gpao_id="process-source-1",
            code="OPS",
            libelle="Operations",
        )
        process_outside_scope = Processus(
            id="process-outside-scope",
            source_gpao_id="process-source-2",
            code="SUPPORT",
            libelle="Support",
        )
        session.add_all([process_in_scope, process_outside_scope])
        session.add(
            UserRoleAssignment(
                matricule=users["manager"].matricule,
                role_code="manager",
                processus_id=process_in_scope.id,
            )
        )
        session.commit()

    actor: dict[str, object] = {
        "user": users["learner"],
        "roles": ["apprenant"],
    }

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    app.dependency_overrides[obtenir_session] = test_session
    app.dependency_overrides[current_user] = lambda: actor["user"]
    app.dependency_overrides[get_roles] = lambda: actor["roles"]
    client = TestClient(app)
    yield client, actor, users
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _create_reclamation(client: TestClient, processus_id: str) -> str:
    response = client.post(
        "/api/reclamations",
        json={
            "processus_id": processus_id,
            "type_reclamation": "Conditions de travail",
            "titre": f"Question about {processus_id}",
            "description": "Description détaillée de la réclamation.",
        },
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_learner_sees_only_own_reclamations(reclamation_client):
    client, actor, users = reclamation_client
    own_id = _create_reclamation(client, "process-in-scope")

    actor["user"] = users["other_learner"]
    other_id = _create_reclamation(client, "process-outside-scope")
    response = client.get("/api/reclamations?vue=apprenant")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [other_id]
    assert own_id not in {item["id"] for item in response.json()}


def test_manager_is_limited_to_assigned_plpf_scope(reclamation_client):
    client, actor, users = reclamation_client
    actor["user"] = users["learner"]
    in_scope_id = _create_reclamation(client, "process-in-scope")
    outside_scope_id = _create_reclamation(client, "process-outside-scope")

    actor["user"] = users["manager"]
    actor["roles"] = ["manager"]
    own_id = _create_reclamation(client, "process-outside-scope")
    response = client.get("/api/reclamations?vue=gestion")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {in_scope_id, own_id}

    accepted = client.patch(
        f"/api/reclamations/{in_scope_id}",
        json={"statut": "EN_COURS", "reponse": "Nous vérifions votre demande."},
    )
    assert accepted.status_code == 200
    assert accepted.json()["statut"] == "EN_COURS"

    denied = client.patch(
        f"/api/reclamations/{outside_scope_id}",
        json={"statut": "EN_COURS", "reponse": "Nous vérifions votre demande."},
    )
    assert denied.status_code == 403


def test_admin_can_view_all_reclamations(reclamation_client):
    client, actor, users = reclamation_client
    first_id = _create_reclamation(client, "process-in-scope")
    second_id = _create_reclamation(client, "process-outside-scope")

    actor["user"] = users["admin"]
    actor["roles"] = ["admin"]
    own_id = _create_reclamation(client, "process-outside-scope")
    response = client.get("/api/reclamations?vue=gestion")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {first_id, second_id, own_id}

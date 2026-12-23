from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.base import Base, obtenir_session
from app.dependencies import get_roles
from app.env.env import parametres
from app.main import app
from app.models.entities import Processus, TypeReclamation, User, UserRoleAssignment
from app.routers.courses.dependencies import current_user
from app.services.notifications import reclamation as reclamation_notifications


@pytest.fixture
def reclamation_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, dict, dict[str, User], list[dict[str, str]]], None, None]:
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
            "responsable": User(
                id="responsable-id",
                keycloak_subject="responsable-subject",
                nom="Responsable",
                email="responsable@example.test",
                matricule="responsable-matricule",
            ),
            "responsable2": User(
                id="responsable2-id",
                keycloak_subject="responsable2-subject",
                nom="Responsable 2",
                email="responsable2@example.test",
                matricule="responsable2-matricule",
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
        session.add(
            UserRoleAssignment(
                matricule=users["responsable"].matricule,
                role_code="reclamation_responsable",
                processus_id=process_in_scope.id,
            )
        )
        session.add(
            UserRoleAssignment(
                matricule=users["responsable2"].matricule,
                role_code="reclamation_responsable",
                processus_id=process_in_scope.id,
            )
        )
        session.add_all(
            [
                TypeReclamation(libelle="Conditions de travail"),
                TypeReclamation(libelle="Retour de formation"),
                TypeReclamation(libelle="Relations professionnelles"),
                TypeReclamation(libelle="Organisation et information"),
            ]
        )
        session.commit()

    actor: dict[str, object] = {
        "user": users["learner"],
        "roles": ["apprenant"],
    }

    envoyes: list[dict[str, str]] = []

    def fake_envoyer_email(
        destinataire: str,
        sujet: str,
        corps_html: str,
        **kwargs: object,
    ) -> None:
        envoyes.append(
            {
                "destinataire": destinataire,
                "sujet": sujet,
                "corps_html": corps_html,
                **kwargs,
            }
        )

    monkeypatch.setattr(
        reclamation_notifications, "envoyer_email", fake_envoyer_email
    )

    monkeypatch.setattr(parametres, "mail_test_destinataire", "test@example.test")

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    app.dependency_overrides[obtenir_session] = test_session
    app.dependency_overrides[current_user] = lambda: actor["user"]
    app.dependency_overrides[get_roles] = lambda: actor["roles"]
    client = TestClient(app)
    yield client, actor, users, envoyes
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _create_reclamation(
    client: TestClient,
    processus_id: str,
    responsable_matricule: str | None = None,
) -> str:
    payload: dict[str, object] = {
        "processus_id": processus_id,
        "type_reclamation": "Conditions de travail",
        "titre": f"Question about {processus_id}",
        "description": "Description détaillée de la réclamation.",
    }
    if responsable_matricule is not None:
        payload["responsable_matricule"] = responsable_matricule
    response = client.post("/api/reclamations", json=payload)
    assert response.status_code == 201
    return response.json()["id"]


def test_learner_sees_only_own_reclamations(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    own_id = _create_reclamation(client, "process-in-scope")

    actor["user"] = users["other_learner"]
    other_id = _create_reclamation(client, "process-outside-scope")
    response = client.get("/api/reclamations?vue=apprenant")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [other_id]
    assert own_id not in {item["id"] for item in response.json()}


def test_manager_is_limited_to_assigned_plpf_scope(reclamation_client):
    client, actor, users, envoyes = reclamation_client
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
    client, actor, users, envoyes = reclamation_client
    first_id = _create_reclamation(client, "process-in-scope")
    second_id = _create_reclamation(client, "process-outside-scope")

    actor["user"] = users["admin"]
    actor["roles"] = ["admin"]
    own_id = _create_reclamation(client, "process-outside-scope")
    response = client.get("/api/reclamations?vue=gestion")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {first_id, second_id, own_id}


def test_reclamation_responsable_is_limited_to_assigned_process(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    in_scope_id = _create_reclamation(client, "process-in-scope")
    outside_scope_id = _create_reclamation(client, "process-outside-scope")

    actor["user"] = users["responsable"]
    actor["roles"] = ["reclamation_responsable", "apprenant"]
    response = client.get("/api/reclamations?vue=gestion")

    assert response.status_code == 200
    assert {item["id"] for item in response.json()} == {in_scope_id}

    accepted = client.patch(
        f"/api/reclamations/{in_scope_id}",
        json={"statut": "EN_COURS", "reponse": "Nous vérifions votre demande."},
    )
    assert accepted.status_code == 200

    denied = client.patch(
        f"/api/reclamations/{outside_scope_id}",
        json={"statut": "EN_COURS", "reponse": "Nous vérifions votre demande."},
    )
    assert denied.status_code == 403


def test_creation_notifye_sur_email_de_test(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    reclamation_id = _create_reclamation(
        client, "process-in-scope", responsable_matricule="responsable-matricule"
    )

    assert len(envoyes) == 1
    email = envoyes[0]
    assert email["destinataire"] == "test@example.test"
    assert reclamation_id[:8] in email["sujet"]
    assert "Question about process-in-scope" in email["corps_html"]
    assert "Conditions de travail" in email["corps_html"]


def test_creation_enregistre_responsable_matricule(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    reclamation_id = _create_reclamation(
        client, "process-in-scope", responsable_matricule="responsable-matricule"
    )

    response = client.get("/api/reclamations?vue=apprenant")
    assert response.status_code == 200
    items = response.json()
    item = next(i for i in items if i["id"] == reclamation_id)
    assert item["responsable_matricule"] == "responsable-matricule"


def test_creation_envoie_toujours_sur_email_de_test(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    _create_reclamation(client, "process-outside-scope")

    assert len(envoyes) == 1
    assert envoyes[0]["destinataire"] == "test@example.test"


def test_echec_envoi_mail_ne_empeche_pas_la_creation(reclamation_client, monkeypatch):
    client, actor, users, envoyes = reclamation_client

    def echec(*args: object, **kwargs: object) -> None:
        raise RuntimeError("API indisponible")

    monkeypatch.setattr("app.routers.reclamations.notifier_responsable", echec)
    reclamation_id = _create_reclamation(client, "process-in-scope")
    assert reclamation_id


def test_admin_ajoute_un_type_de_reclamation(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    actor["user"] = users["admin"]
    actor["roles"] = ["admin"]

    created = client.post("/api/reclamations/types", json={"libelle": "Transport"})
    assert created.status_code == 201
    type_id = created.json()["id"]
    assert created.json()["libelle"] == "Transport"

    liste = client.get("/api/reclamations/types")
    assert liste.status_code == 200
    assert any(item["id"] == type_id for item in liste.json())

    actor["user"] = users["learner"]
    actor["roles"] = ["apprenant"]
    recree = client.post(
        "/api/reclamations",
        json={
            "processus_id": "process-in-scope",
            "type_reclamation": "Transport",
            "titre": "Transport en retard",
            "description": "Le transport revient systématiquement en retard.",
        },
    )
    assert recree.status_code == 201
    assert recree.json()["type_reclamation"] == "Transport"


def test_type_de_reclamation_duplique(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    actor["user"] = users["admin"]
    actor["roles"] = ["admin"]

    premier = client.post("/api/reclamations/types", json={"libelle": "Transport"})
    assert premier.status_code == 201

    duplicate = client.post("/api/reclamations/types", json={"libelle": "transport"})
    assert duplicate.status_code == 409


def test_non_admin_ne_ajoute_pas_de_type(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    actor["user"] = users["manager"]
    actor["roles"] = ["manager"]

    response = client.post("/api/reclamations/types", json={"libelle": "Transport"})
    assert response.status_code == 403


def test_type_de_reclamation_inconnu_refuse(reclamation_client):
    client, actor, users, envoyes = reclamation_client
    actor["user"] = users["learner"]
    actor["roles"] = ["apprenant"]

    response = client.post(
        "/api/reclamations",
        json={
            "processus_id": "process-in-scope",
            "type_reclamation": "Inconnu",
            "titre": "Type inconnu",
            "description": "Cette réclamation utilise un type non configuré.",
        },
    )
    assert response.status_code == 422

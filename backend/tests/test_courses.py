from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.base import Base, obtenir_session
from app.dependencies import decode_access_token, get_roles
from app.main import app
from app.models.entities import Survey, TrainingSession
from app.models.plpf import Fonction, LigneProduction, Plan, Processus

JETON = {
    "sub": "cours-test-manager",
    "preferred_username": "manager.test",
    "email": "manager.test@example.test",
}

PLPF_LOCAL = {
    "processus_id": "processus-local",
    "ligne_id": "ligne-locale",
    "plan_id": "plan-local",
    "fonction_id": "fonction-locale",
}


@pytest.fixture
def cours_client(tmp_path) -> Iterator[TestClient]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'cours-test.db'}",
        connect_args={"check_same_thread": False},
    )
    event.listen(
        engine,
        "connect",
        lambda connection, _: connection.execute("PRAGMA foreign_keys=ON"),
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_session() -> Iterator[Session]:
        with sessions() as session:
            yield session

    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[obtenir_session] = override_session
    app.dependency_overrides[decode_access_token] = lambda: dict(JETON)
    app.dependency_overrides[get_roles] = lambda: ["manager"]

    with sessions() as session:
        session.add(Processus(id="processus-local", source_gpao_id="p", code="P1", libelle="Processus"))
        session.flush()
        session.add(LigneProduction(id="ligne-locale", processus_id="processus-local", source_gpao_id="l", code="L1", libelle="Ligne"))
        session.flush()
        session.add(Plan(id="plan-local", ligne_id="ligne-locale", source_gpao_id="pl", code="PL1", libelle="Plan"))
        session.flush()
        session.add(Fonction(id="fonction-locale", plan_id="plan-local", source_gpao_id="f", code="F1", libelle="Fonction"))
        session.commit()

    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)
        engine.dispose()


def test_creation_cours_sans_cree_par_est_attribuee_au_jeton(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Habilitation sécurité machine",
            "description": "Cours de test",
            "objectifs": "Savoir intervenir en sécurité",
            **PLPF_LOCAL,
        },
    )

    assert created.status_code == 201, created.text
    course = created.json()
    assert course["statut"] == "BROUILLON"
    # Le backend déduit l'auteur du jeton et provisionne l'utilisateur local.
    assert course["cree_par"]

    mine = cours_client.get("/api/courses/my-courses")
    assert mine.status_code == 200, mine.text
    assert [item["id"] for item in mine.json()] == [course["id"]]


def test_creation_cours_refuse_un_plpf_inconnu(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours invalide", **{**PLPF_LOCAL, "fonction_id": "inconnue"}},
    )

    assert created.status_code == 400
    assert "Fonction" in created.json()["detail"]


def test_update_cours_refuse_des_donnees_invalides(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours initial", **PLPF_LOCAL},
    )
    course_id = created.json()["id"]

    updated = cours_client.put(
        f"/api/courses/{course_id}",
        json={"titre": ""},
    )

    assert updated.status_code == 422
    assert any(error["loc"] == ["body", "titre"] for error in updated.json()["detail"])


def test_update_lesson_refuse_des_donnees_invalides(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours initial",
            **PLPF_LOCAL,
            "modules": [{"titre": "Module", "ordre": 1, "lecons": [{"titre": "Leçon", "ordre": 1}]}],
        },
    )
    course_id = created.json()["id"]
    lesson_id = created.json()["modules"][0]["lecons"][0]["id"]

    updated = cours_client.put(
        f"/api/courses/{course_id}/lessons/{lesson_id}",
        json={"titre": "", "ordre": 0, "duree_estimee": -1},
    )

    assert updated.status_code == 422
    assert any(error["loc"] == ["body", "titre"] for error in updated.json()["detail"])
    assert any(error["loc"] == ["body", "ordre"] for error in updated.json()["detail"])
    assert any(error["loc"] == ["body", "duree_estimee"] for error in updated.json()["detail"])


def test_creation_cours_resout_les_identifiants_sources_gpao(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec identifiants GPAO",
            "processus_id": "p",
            "ligne_id": "l",
            "plan_id": "pl",
            "fonction_id": "f",
        },
    )

    assert created.status_code == 201, created.text
    course = created.json()
    assert course["processus_id"] == "processus-local"
    assert course["ligne_id"] == "ligne-locale"
    assert course["plan_id"] == "plan-local"
    assert course["fonction_id"] == "fonction-locale"


def test_liste_cours_expose_les_identifiants_gpao_des_references(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec identifiants GPAO",
            "processus_id": "p",
            "ligne_id": "l",
            "plan_id": "pl",
            "fonction_id": "f",
        },
    )

    response = cours_client.get("/api/courses")

    assert response.status_code == 200, response.text
    course = next(item for item in response.json() if item["id"] == created.json()["id"])
    assert course["processus_id"] == "processus-local"
    assert course["processus_source_id"] == "p"
    assert course["ligne_source_id"] == "l"
    assert course["plan_source_id"] == "pl"
    assert course["fonction_source_id"] == "f"


def test_creation_cours_enregistre_modules_et_lecons(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours structuré",
            "description": "Description du cours",
            "objectifs": "Objectif pédagogique",
            "public_cible": "Opérateurs",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Module sécurité",
                    "ordre": 1,
                    "lecons": [
                        {
                            "titre": "Identifier les risques",
                            "contenu_texte": "Contenu réel de la leçon",
                            "duree_estimee": 15,
                        }
                    ],
                },
                {
                    "titre": "Module intervention",
                    "ordre": 2,
                    "lecons": [
                        {
                            "titre": "Préparer une intervention",
                            "contenu_texte": "Contenu du second module",
                            "duree_estimee": 15,
                        }
                    ],
                },
            ],
        },
    )

    assert created.status_code == 201, created.text
    created_course = created.json()
    assert created_course["description"] == "Description du cours"
    assert created_course["objectifs"] == "Objectif pédagogique"
    assert created_course["public_cible"] == "Opérateurs"
    assert "modules" in created_course, created.text
    assert created_course["modules"][0]["titre"] == "Module sécurité"
    assert created_course["modules"][0]["lecons"][0]["titre"] == "Identifier les risques"
    assert created_course["modules"][0]["lecons"][0]["module_id"] == created_course["modules"][0]["id"]
    assert created_course["modules"][1]["lecons"][0]["ordre"] == 1
    assert created_course["modules"][1]["lecons"][0]["module_id"] == created_course["modules"][1]["id"]

    fetched = cours_client.get(f"/api/courses/{created_course['id']}")
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["modules"][0]["lecons"][0]["contenu_texte"] == "Contenu réel de la leçon"


def test_suppression_cours_et_confirmation_de_son_absence(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours à supprimer",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Module à supprimer",
                    "ordre": 1,
                    "lecons": [
                        {"titre": "Leçon à supprimer", "ordre": 1},
                    ],
                },
            ],
        },
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]

    deleted = cours_client.delete(f"/api/courses/{course_id}")
    assert deleted.status_code == 200, deleted.text
    assert cours_client.get(f"/api/courses/{course_id}").status_code == 404


def test_suppression_cours_utilise_par_une_session_est_refusee(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours avec session", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]

    session_factory = app.dependency_overrides[obtenir_session]
    with next(session_factory()) as db:
        db.add(TrainingSession(cours_id=course_id, titre_annonce="Session planifiée"))
        db.commit()

    deleted = cours_client.delete(f"/api/courses/{course_id}")

    assert deleted.status_code == 409, deleted.text
    assert "Aucune donnée n'a été supprimée" in deleted.json()["detail"]
    assert cours_client.get(f"/api/courses/{course_id}").status_code == 200


def test_suppression_cours_detache_et_conserve_le_sondage(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours avec sondage historique", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    creator_id = created.json()["cree_par"]

    session_factory = app.dependency_overrides[obtenir_session]
    generator = session_factory()
    db = next(generator)
    try:
        db.add(
            Survey(
                titre="Sondage indépendant",
                cree_par=creator_id,
            )
        )
        db.commit()
    finally:
        generator.close()

    deleted = cours_client.delete(f"/api/courses/{course_id}")

    assert deleted.status_code == 200, deleted.text
    generator = session_factory()
    db = next(generator)
    try:
        survey = db.query(Survey).filter_by(titre="Sondage indépendant").one_or_none()
        assert survey is not None
    finally:
        generator.close()

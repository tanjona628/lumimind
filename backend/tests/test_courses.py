import asyncio
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import decode_access_token, get_roles
from app.main import app
from app.models.entities import CourseValidation, CourseVersion, Survey, TrainingSession
from app.models.plpf import Fonction, LigneProduction, Plan, Processus
from app.routers.courses import cours as courses_router
from app.services import course_pdf_storage
from app.services import keycloak as keycloak_service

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


def test_assignation_keycloak_est_enregistree_sur_le_cours(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    async def fake_assignable_user(user_id: str):
        assert user_id == "keycloak-user-id"
        return {"id": user_id, "matricule": "EMP-042", "nom": "Ada Lovelace"}

    async def fake_assignable_users(search: str, first: int = 0):
        assert first == 0
        if not search:
            return [{"id": "keycloak-user-id", "matricule": "EMP-042", "nom": "Ada Lovelace"}]
        assert search == "Ada Lovelace"
        return [{"id": "keycloak-user-id", "matricule": "EMP-042", "nom": "Ada Lovelace"}]

    monkeypatch.setattr(courses_router, "fetch_assignable_user", fake_assignable_user)
    monkeypatch.setattr(courses_router, "search_assignable_users", fake_assignable_users)

    initial_users = cours_client.get("/api/courses/utilisateurs-assignables")
    assert initial_users.status_code == 200
    assert len(initial_users.json()) == 1

    users = cours_client.get(
        "/api/courses/utilisateurs-assignables", params={"search": "Ada Lovelace"}
    )
    assert users.status_code == 200
    assert users.json() == [
        {"id": "keycloak-user-id", "matricule": "EMP-042", "nom": "Ada Lovelace"}
    ]

    too_short = cours_client.get("/api/courses/utilisateurs-assignables", params={"search": "A"})
    assert too_short.status_code == 422

    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours assigné", **PLPF_LOCAL, "assignation_id": "keycloak-user-id"},
    )
    assert created.status_code == 201, created.text
    assert created.json()["assignation_id"] == "keycloak-user-id"
    assert created.json()["assignation_matricule"] == "EMP-042"
    assert created.json()["assignation_nom"] == "Ada Lovelace"

    listed = cours_client.get("/api/courses")
    saved = next(item for item in listed.json() if item["id"] == created.json()["id"])
    assert saved["assignation_nom"] == "Ada Lovelace"


def test_plusieurs_utilisateurs_peuvent_etre_assignes_a_un_cours(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    assignable_users = {
        "keycloak-user-1": {"id": "keycloak-user-1", "matricule": "EMP-001", "nom": "Ada Lovelace"},
        "keycloak-user-2": {"id": "keycloak-user-2", "matricule": "EMP-002", "nom": "Grace Hopper"},
    }

    async def fake_assignable_user(user_id: str):
        return assignable_users.get(user_id)

    monkeypatch.setattr(courses_router, "fetch_assignable_user", fake_assignable_user)
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours multi-assigné",
            **PLPF_LOCAL,
            "assignation_ids": ["keycloak-user-1", "keycloak-user-2"],
        },
    )

    assert created.status_code == 201, created.text
    course = created.json()
    assert [user["id"] for user in course["assignations"]] == [
        "keycloak-user-1",
        "keycloak-user-2",
    ]
    assert course["assignation_ids"] == ["keycloak-user-1", "keycloak-user-2"]
    assert course["assignation_id"] == "keycloak-user-1"
    assert course["assignation_nom"] == "Ada Lovelace"


def test_tous_les_utilisateurs_keycloak_peuvent_etre_assignes_avec_exclusions(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    users = [
        {"id": f"keycloak-user-{index}", "matricule": f"EMP-{index:03}", "nom": f"User {index}"}
        for index in range(3)
    ]

    async def fake_all_assignable_users():
        return users

    monkeypatch.setattr(courses_router, "get_all_assignable_users", fake_all_assignable_users)
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours pour tous",
            **PLPF_LOCAL,
            "assigner_tous_utilisateurs": True,
            "assignation_exclue_ids": ["keycloak-user-1"],
        },
    )

    assert created.status_code == 201, created.text
    assert created.json()["assignation_ids"] == ["keycloak-user-0", "keycloak-user-2"]


def test_creation_cours_accepte_plus_de_100_assignations(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    users = [
        {"id": f"user-{index}", "matricule": f"EMP-{index:03}", "nom": f"User {index}"}
        for index in range(101)
    ]

    monkeypatch.setitem(app.dependency_overrides, obtenir_session_gpao_optionnelle, lambda: object())
    monkeypatch.setattr(courses_router, "list_all_assignable_users", lambda _gpao: users)

    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours pour plus de 100 utilisateurs",
            **PLPF_LOCAL,
            "assigner_tous_utilisateurs": True,
        },
    )

    assert created.status_code == 201, created.text
    assert len(created.json()["assignation_ids"]) == 101


def test_creation_cours_assigne_tous_les_membres_de_plusieurs_groupes(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    users_by_group = {
        "group-1": [
            {"id": f"user-{index}", "matricule": f"EMP-{index:03}", "nom": f"User {index}"}
            for index in range(101)
        ],
        "group-2": [
            {"id": "user-100", "matricule": "EMP-100", "nom": "User 100"},
            {"id": "user-101", "matricule": "EMP-101", "nom": "User 101"},
        ],
    }

    def fake_group_users(_reference, _gpao, group_id, _search, skip, limit):
        return users_by_group[group_id][skip : skip + limit]

    monkeypatch.setitem(app.dependency_overrides, obtenir_session_gpao_optionnelle, lambda: object())
    monkeypatch.setitem(app.dependency_overrides, obtenir_session_reference_optionnelle, lambda: object())
    monkeypatch.setattr(courses_router, "list_group_users", fake_group_users)
    monkeypatch.setattr(
        courses_router,
        "_resolve_assignations",
        lambda user_ids, _gpao: [
            {"id": user_id, "matricule": "EMP-EXTRA", "nom": "User extra"}
            for user_id in user_ids
        ],
    )

    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours multi-groupes",
            **PLPF_LOCAL,
            "assignation_groupe_ids": ["group-1", "group-2"],
            "assignation_ids": ["user-extra"],
            "assignation_exclue_ids": ["user-100"],
        },
    )

    assert created.status_code == 201, created.text
    assert len(created.json()["assignation_ids"]) == 102
    assert "user-extra" in created.json()["assignation_ids"]
    assert "user-100" not in created.json()["assignation_ids"]


def test_chargement_complet_keycloak_parcourt_toutes_les_pages(
    monkeypatch: pytest.MonkeyPatch,
):
    first_page = [
        {"id": f"keycloak-user-{index}", "username": f"EMP-{index:03}", "firstName": "User"}
        for index in range(99)
    ]
    first_page.append({"id": "", "username": ""})
    second_page = [{"id": "keycloak-user-100", "username": "EMP-100", "firstName": "User"}]
    requested_offsets: list[int] = []

    async def fake_fetch_keycloak_users(search: str, first: int, max_results: int):
        assert search == ""
        assert max_results == 100
        requested_offsets.append(first)
        return first_page if first == 0 else second_page if first == 100 else []

    monkeypatch.setattr(keycloak_service, "_fetch_keycloak_users", fake_fetch_keycloak_users)
    users = asyncio.run(keycloak_service.get_all_assignable_users())

    assert requested_offsets == [0, 100]
    assert len(users) == 100
    assert "keycloak-user-100" in {user["id"] for user in users}


def test_cours_pdf_sans_lecons_est_persistant(cours_client: TestClient):
    pdf_url = "https://example.com/formation.pdf"
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Support PDF", **PLPF_LOCAL, "pdf_url": pdf_url},
    )

    assert created.status_code == 201, created.text
    assert created.json()["pdf_url"] == pdf_url
    assert created.json()["modules"] == []

    fetched = cours_client.get(f"/api/courses/{created.json()['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["pdf_url"] == pdf_url


def test_cours_stocke_et_sert_le_pdf_televerse(
    cours_client: TestClient,
    tmp_path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(course_pdf_storage, "COURSE_PDF_ROOT", tmp_path / "storage" / "ged" / "cours")
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Support local", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    pdf_bytes = b"%PDF-1.7\nPDF test content"

    uploaded = cours_client.post(
        f"/api/courses/{course_id}/pdf",
        files={"file": ("formation.pdf", pdf_bytes, "application/pdf")},
    )

    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["pdf_url"] == f"/api/courses/{course_id}/pdf"
    downloaded = cours_client.get(uploaded.json()["pdf_url"])
    assert downloaded.status_code == 200
    assert downloaded.content == pdf_bytes
    assert downloaded.headers["content-type"] == "application/pdf"

    replacement_bytes = b"%PDF-1.7\nReplacement PDF"
    replaced = cours_client.post(
        f"/api/courses/{course_id}/pdf",
        files={"file": ("replacement.pdf", replacement_bytes, "application/pdf")},
    )
    assert replaced.status_code == 200
    assert cours_client.get(replaced.json()["pdf_url"]).content == replacement_bytes

    deleted = cours_client.delete(f"/api/courses/{course_id}")
    assert deleted.status_code == 200
    assert cours_client.get(replaced.json()["pdf_url"]).status_code == 404


def test_lien_pdf_refuse_un_protocole_non_http(cours_client: TestClient):
    response = cours_client.post(
        "/api/courses",
        json={"titre": "Lien invalide", **PLPF_LOCAL, "pdf_url": "javascript:alert(1)"},
    )

    assert response.status_code == 422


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


def test_update_cours_resout_les_identifiants_sources_gpao(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours initial", **PLPF_LOCAL},
    )
    course_id = created.json()["id"]

    updated = cours_client.put(
        f"/api/courses/{course_id}",
        json={
            "processus_id": "p",
            "ligne_id": "l",
            "plan_id": "pl",
            "fonction_id": "f",
        },
    )

    assert updated.status_code == 200, updated.text
    course = updated.json()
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
                    "contenu_texte": "<p>Pages du module</p>",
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
    assert fetched.json()["modules"][0]["contenu_texte"] == "<p>Pages du module</p>"
    assert fetched.json()["modules"][0]["lecons"][0]["contenu_texte"] == "Contenu réel de la leçon"


def test_pages_webp_de_module_peuvent_etre_stockees_et_lues(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec pages A4",
            **PLPF_LOCAL,
            "modules": [{"titre": "Module 1", "ordre": 1, "lecons": []}],
        },
    )
    course = created.json()
    module = course["modules"][0]
    webp = b"RIFF\x04\x00\x00\x00WEBPtest"

    uploaded = cours_client.put(
        f"/api/courses/{course['id']}/modules/{module['id']}/pages/1",
        files={"file": ("page.webp", webp, "image/webp")},
    )

    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["url"] == f"/api/courses/{course['id']}/modules/{module['id']}/pages/1"

    downloaded = cours_client.get(uploaded.json()["url"])
    assert downloaded.status_code == 200
    assert downloaded.headers["content-type"] == "image/webp"
    assert downloaded.content == webp


def test_creation_cours_enregistre_les_sous_chapitres_et_pages_pdf(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec plan PDF",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Partie 1",
                    "ordre": 1,
                    "page_pdf": 5,
                    "lecons": [
                        {
                            "titre": "Chapitre 1",
                            "page_pdf": 7,
                            "sous_chapitres": [
                                {
                                    "titre": "Sous-chapitre 1.1",
                                    "page_pdf": 9,
                                    "contenu_texte": "Contenu du sous-chapitre",
                                }
                            ],
                        }
                    ],
                }
            ],
        },
    )

    assert created.status_code == 201, created.text
    module = created.json()["modules"][0]
    chapter = module["lecons"][0]
    subchapter = chapter["sous_chapitres"][0]
    assert module["page_pdf"] == 5
    assert chapter["page_pdf"] == 7
    assert subchapter["page_pdf"] == 9
    assert subchapter["parent_id"] == chapter["id"]

    fetched = cours_client.get(f"/api/courses/{created.json()['id']}")
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["modules"][0]["lecons"][0]["sous_chapitres"][0]["contenu_texte"] == (
        "Contenu du sous-chapitre"
    )


def test_mise_a_jour_cours_conserve_les_identifiants_de_larborescence(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours hiérarchique",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Partie 1",
                    "ordre": 1,
                    "lecons": [{"titre": "Chapitre 1", "ordre": 1}],
                }
            ],
        },
    )
    assert created.status_code == 201, created.text
    module = created.json()["modules"][0]
    chapter = module["lecons"][0]

    updated = cours_client.put(
        f"/api/courses/{created.json()['id']}",
        json={
            "modules": [
                {
                    "id": module["id"],
                    "titre": "Partie renommée",
                    "ordre": 1,
                    "lecons": [
                        {
                            "id": chapter["id"],
                            "titre": "Chapitre 1",
                            "sous_chapitres": [{"titre": "Nouvelle section", "page_pdf": 12}],
                        }
                    ],
                },
                {
                    "titre": "Partie ajoutée",
                    "ordre": 2,
                    "lecons": [{"titre": "Nouveau chapitre"}],
                },
            ]
        },
    )

    assert updated.status_code == 200, updated.text
    updated_module = updated.json()["modules"][0]
    updated_chapter = updated_module["lecons"][0]
    assert updated_module["id"] == module["id"]
    assert updated_chapter["id"] == chapter["id"]
    assert updated_chapter["sous_chapitres"][0]["titre"] == "Nouvelle section"
    assert updated.json()["modules"][1]["titre"] == "Partie ajoutée"
    assert updated.json()["modules"][1]["lecons"][0]["titre"] == "Nouveau chapitre"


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


def test_suppression_cours_efface_versions_et_validations_associees(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours avec historique", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    submitted = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert submitted.status_code == 200, submitted.text

    session_factory = app.dependency_overrides[obtenir_session]
    generator = session_factory()
    db = next(generator)
    try:
        db.add(
            CourseValidation(
                cours_id=course_id,
                niveau=1,
                statut="VALIDE_N1",
            )
        )
        db.commit()
    finally:
        generator.close()

    deleted = cours_client.delete(f"/api/courses/{course_id}")

    assert deleted.status_code == 200, deleted.text
    assert cours_client.get(f"/api/courses/{course_id}").status_code == 404
    generator = session_factory()
    db = next(generator)
    try:
        assert db.query(CourseVersion).filter_by(cours_id=course_id).count() == 0
        assert db.query(CourseValidation).filter_by(cours_id=course_id).count() == 0
    finally:
        generator.close()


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


def test_soumissions_cours_creent_des_versions_immutables(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours v1",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Module",
                    "ordre": 1,
                    "lecons": [
                        {"titre": "Leçon", "contenu_texte": "Contenu v1"},
                    ],
                },
            ],
        },
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    lesson_id = created.json()["modules"][0]["lecons"][0]["id"]

    first_submission = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert first_submission.status_code == 200, first_submission.text
    assert first_submission.json()["numero_version"] == 1

    lesson_update = cours_client.put(
        f"/api/courses/{course_id}/lessons/{lesson_id}",
        json={"contenu_texte": "Contenu v2"},
    )
    assert lesson_update.status_code == 200, lesson_update.text
    updated_course = cours_client.get(f"/api/courses/{course_id}")
    assert updated_course.json()["statut"] == "BROUILLON"

    updated = cours_client.put(f"/api/courses/{course_id}", json={"titre": "Cours v2"})
    assert updated.status_code == 200, updated.text
    assert updated.json()["statut"] == "BROUILLON"

    second_submission = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert second_submission.status_code == 200, second_submission.text
    assert second_submission.json()["numero_version"] == 2

    versions = cours_client.get(f"/api/courses/{course_id}/versions")
    assert versions.status_code == 200, versions.text
    assert [version["numero_version"] for version in versions.json()] == [1, 2]
    assert versions.json()[0]["snapshot"]["titre"] == "Cours v1"
    assert versions.json()[1]["snapshot"]["titre"] == "Cours v2"
    assert versions.json()[0]["snapshot"]["modules"][0]["lecons"][0]["contenu_texte"] == "Contenu v1"
    assert versions.json()[1]["snapshot"]["modules"][0]["lecons"][0]["contenu_texte"] == "Contenu v2"


def test_admin_peut_demander_une_correction_pour_un_cours_soumis(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours à corriger", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    submitted = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert submitted.status_code == 200, submitted.text

    app.dependency_overrides[get_roles] = lambda: ["admin"]
    correction = cours_client.post(
        f"/api/courses/{course_id}/demander-correction",
        json={"commentaire": "Préciser les consignes de sécurité."},
    )

    assert correction.status_code == 200, correction.text
    assert correction.json()["statut"] == "CORRECTION_REQUISE"

    empty_comment = cours_client.post(
        f"/api/courses/{course_id}/demander-correction",
        json={"commentaire": "   "},
    )
    assert empty_comment.status_code == 422
    versions = cours_client.get(f"/api/courses/{course_id}/versions")
    assert [version["numero_version"] for version in versions.json()] == [1]
    assert versions.json()[0]["snapshot"]["titre"] == "Cours à corriger"

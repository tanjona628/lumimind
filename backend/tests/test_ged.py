from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao
from app.dependencies import decode_access_token, get_roles
from app.main import app
from app.models.plpf import Fonction, LigneProduction, Plan, Processus
from app.routers.ged import config, documents as ged_documents


@pytest.fixture
def ged_client(tmp_path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'ged-test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_session() -> Iterator[Session]:
        with test_sessions() as session:
            yield session

    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[obtenir_session] = override_session
    app.dependency_overrides[obtenir_session_gpao] = lambda: None
    app.dependency_overrides[decode_access_token] = lambda: {
        "sub": "ged-test-manager",
        "preferred_username": "manager.test",
        "email": "manager.test@example.test",
    }
    app.dependency_overrides[get_roles] = lambda: ["manager"]
    monkeypatch.setattr(config, "STORAGE_ROOT", tmp_path / "storage" / "ged")
    monkeypatch.setattr(config, "MEDIA_ROOT", tmp_path / "storage" / "media")
    monkeypatch.setattr(config, "TEMP_MEDIA_ROOT", tmp_path / "storage" / "media-temp")

    with test_sessions() as session:
        session.add_all([
            Processus(id="processus-local", source_gpao_id="processus-gpao", code="P1", libelle="Production"),
            Processus(id="processus-admin", source_gpao_id="processus-admin-gpao", code="ADM", libelle="Administration"),
            LigneProduction(id="ligne-locale", processus_id="processus-local", source_gpao_id="ligne-gpao", code="L1", libelle="Ligne"),
            Plan(id="plan-local", ligne_id="ligne-locale", source_gpao_id="plan-gpao", code="PL1", libelle="Plan"),
            Fonction(id="fonction-locale", plan_id="plan-local", source_gpao_id="fonction-gpao", code="F1", libelle="Fonction"),
        ])
        session.commit()

    monkeypatch.setattr(
        ged_documents,
        "resolve_plpf",
        lambda _db, _gpao, processus_id, _ligne, _plan, _fonction: (
            ("processus-admin", None, None, None)
            if processus_id == "processus-admin-gpao"
            else ("processus-local", "ligne-locale", "plan-local", "fonction-locale")
        ),
    )

    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)
        engine.dispose()


def test_ged_persiste_document_versions_historique_et_fichiers(ged_client: TestClient):
    created = ged_client.post(
        "/api/ged/documents",
        data={
            "titre": "Procédure test",
            "description": "Document de test",
            "processus_id": "processus-gpao",
            "ligne_id": "ligne-gpao",
            "plan_id": "plan-gpao",
            "fonction_id": "fonction-gpao",
            "commentaire": "Version initiale",
        },
        files={"file": ("procedure.pdf", b"pdf version 1", "application/pdf")},
    )

    assert created.status_code == 201, created.text
    document = created.json()
    assert document["titre"] == "Procédure test"
    assert document["version_count"] == 1
    version_one = document["versions"][0]
    document_directory = config.STORAGE_ROOT / "PRODUCTION" / "Ligne" / "Plan" / "Fonction" / "PDF"
    assert (document_directory / "v1_procedure.pdf").read_bytes() == b"pdf version 1"
    assert document["id"] not in str((document_directory / "v1_procedure.pdf").relative_to(config.STORAGE_ROOT))

    versioned = ged_client.post(
        f"/api/ged/documents/{document['id']}/versions",
        data={"commentaire": "Mise à jour"},
        files={"file": ("procedure.pdf", b"pdf version 2", "application/pdf")},
    )
    assert versioned.status_code == 201, versioned.text
    assert versioned.json()["current_version"] == 2
    assert (document_directory / "v2_procedure.pdf").read_bytes() == b"pdf version 2"

    listed = ged_client.get("/api/ged/documents")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [document["id"]]

    history = ged_client.get(f"/api/ged/documents/{document['id']}/history")
    assert history.status_code == 200
    assert {entry["action"] for entry in history.json()} == {"CREATE_DOCUMENT", "UPLOAD_VERSION"}

    download = ged_client.get(
        f"/api/ged/documents/{document['id']}/versions/{version_one['id']}/download"
    )
    assert download.status_code == 200
    assert download.content == b"pdf version 1"

    deleted = ged_client.delete(f"/api/ged/documents/{document['id']}")
    assert deleted.status_code == 204, deleted.text
    assert ged_client.get("/api/ged/documents").json() == []
    assert not document_directory.exists()
    assert ged_client.get(
        f"/api/ged/documents/{document['id']}/versions/{version_one['id']}/download"
    ).status_code == 404


def test_ged_accepte_un_processus_hors_production_sans_lpf(ged_client: TestClient):
    uploaded = ged_client.post(
        "/api/ged/documents",
        data={"titre": "Guide administratif", "processus_id": "processus-admin-gpao"},
        files={"file": ("guide.xlsx", b"xlsx content", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )

    assert uploaded.status_code == 201, uploaded.text
    document = uploaded.json()
    assert document["processus_label"] == "Administration"
    assert document["ligne_id"] is None
    assert document["plan_id"] is None
    assert document["fonction_id"] is None
    path = config.STORAGE_ROOT / "ADMINISTRATION" / "XLSX" / "v1_guide.xlsx"
    assert path.read_bytes() == b"xlsx content"


def test_document_storage_path_hors_production_nutilise_pas_de_dossiers_uuid(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "STORAGE_ROOT", tmp_path / "ged")
    path = ged_documents.document_storage_path("Administration", 1, "guide.pdf")

    assert path.relative_to(config.STORAGE_ROOT).parts == ("ADMINISTRATION", "PDF", "v1_guide.pdf")


def test_ged_stocke_les_photos_dans_media(ged_client: TestClient):
    uploaded = ged_client.post(
        "/api/ged/media",
        files={"file": ("photo.png", b"png test content", "image/png")},
    )

    assert uploaded.status_code == 201, uploaded.text
    result = uploaded.json()
    media_id = result["url"].rsplit("/", maxsplit=1)[-1]
    assert (config.TEMP_MEDIA_ROOT / f"{media_id}.png").read_bytes() == b"png test content"
    assert not (config.MEDIA_ROOT / f"{media_id}.png").exists()

    app.dependency_overrides[get_roles] = lambda: []
    fetched = ged_client.get(f"/api/ged/media/{media_id}")
    assert fetched.status_code == 200
    assert fetched.content == b"png test content"

    denied_upload = ged_client.post(
        "/api/ged/media",
        files={"file": ("another.png", b"png test content", "image/png")},
    )
    assert denied_upload.status_code == 403


def test_ged_deplace_les_medias_temporaire_au_creation_du_cours(ged_client: TestClient):
    uploaded = ged_client.post(
        "/api/ged/media",
        files={"file": ("formation.mp4", b"mp4 test content", "video/mp4")},
    )
    media_id = uploaded.json()["url"].rsplit("/", maxsplit=1)[-1]

    created = ged_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec média",
            "description": "Description",
            "objectifs": "Objectif",
            "processus_id": "processus-local",
            "ligne_id": "ligne-locale",
            "plan_id": "plan-local",
            "fonction_id": "fonction-locale",
            "modules": [{
                "titre": "Module",
                "ordre": 1,
                "lecons": [{
                    "titre": "Leçon",
                    "contenu_texte": f'<video src="/api/ged/media/{media_id}"></video>',
                    "duree_estimee": 15,
                }],
            }],
        },
    )

    assert created.status_code == 201, created.text
    assert (config.MEDIA_ROOT / f"{media_id}.mp4").read_bytes() == b"mp4 test content"
    assert not (config.TEMP_MEDIA_ROOT / f"{media_id}.mp4").exists()


def test_suppression_cours_efface_les_medias_associes(ged_client: TestClient, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MEDIA_ROOT", tmp_path / "media")
    monkeypatch.setattr(config, "TEMP_MEDIA_ROOT", tmp_path / "temp-media")
    media_id = "a" * 32
    media_path = config.MEDIA_ROOT / f"{media_id}.png"
    media_path.parent.mkdir(parents=True, exist_ok=True)
    media_path.write_bytes(b"png test content")

    uploaded = ged_client.post(
        "/api/ged/media",
        files={"file": ("remplacable.png", b"temp png content", "image/png")},
    )
    temp_id = uploaded.json()["url"].rsplit("/", maxsplit=1)[-1]
    temp_path = config.TEMP_MEDIA_ROOT / f"{temp_id}.png"
    assert temp_path.exists()

    created = ged_client.post(
        "/api/courses",
        json={
            "titre": "Cours média",
            "description": "Description",
            "processus_id": "processus-local",
            "ligne_id": "ligne-locale",
            "plan_id": "plan-local",
            "fonction_id": "fonction-locale",
            "modules": [{
                "titre": "Module",
                "ordre": 1,
                "lecons": [{
                    "titre": "Leçon",
                    "contenu_texte": f'<img src="/api/ged/media/{media_id}">',
                    "duree_estimee": 15,
                }],
            }],
        },
    )
    assert created.status_code == 201, created.text

    deleted = ged_client.delete(f"/api/courses/{created.json()['id']}")
    assert deleted.status_code == 200, deleted.text
    assert not media_path.exists()
    assert temp_path.exists()


def test_ged_stocke_et_sert_une_video(ged_client: TestClient):
    uploaded = ged_client.post(
        "/api/ged/media",
        files={"file": ("formation.mp4", b"mp4 test content", "video/mp4")},
    )

    assert uploaded.status_code == 201, uploaded.text
    media_id = uploaded.json()["url"].rsplit("/", maxsplit=1)[-1]
    media_path = config.MEDIA_ROOT / f"{media_id}.mp4"
    temp_path = config.TEMP_MEDIA_ROOT / f"{media_id}.mp4"
    assert temp_path.read_bytes() == b"mp4 test content"
    assert not media_path.exists()

    fetched = ged_client.get(uploaded.json()["url"])
    assert fetched.status_code == 200
    assert fetched.headers["content-type"] == "video/mp4"
    assert fetched.content == b"mp4 test content"


def test_ged_persiste_les_medias_des_lecons_ajoutees_et_modifiees(ged_client: TestClient):
    created = ged_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec leçons média",
            "processus_id": "processus-local",
            "ligne_id": "ligne-locale",
            "plan_id": "plan-local",
            "fonction_id": "fonction-locale",
            "modules": [{
                "titre": "Module",
                "ordre": 1,
                "lecons": [{"titre": "Leçon existante", "contenu_texte": ""}],
            }],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    course_id = course["id"]
    lesson_id = course["modules"][0]["lecons"][0]["id"]

    uploaded_for_update = ged_client.post(
        "/api/ged/media",
        files={"file": ("modification.png", b"updated image", "image/png")},
    )
    update_media_id = uploaded_for_update.json()["url"].rsplit("/", maxsplit=1)[-1]
    updated = ged_client.put(
        f"/api/courses/{course_id}/lessons/{lesson_id}",
        json={"contenu_texte": f'<img src="/api/ged/media/{update_media_id}">'},
    )
    assert updated.status_code == 200, updated.text
    assert (config.MEDIA_ROOT / f"{update_media_id}.png").read_bytes() == b"updated image"
    assert ged_client.get(f"/api/ged/media/{update_media_id}").status_code == 200

    uploaded_for_add = ged_client.post(
        "/api/ged/media",
        files={"file": ("ajout.png", b"added image", "image/png")},
    )
    add_media_id = uploaded_for_add.json()["url"].rsplit("/", maxsplit=1)[-1]
    added = ged_client.post(
        f"/api/courses/{course_id}/lessons",
        json={
            "cours_id": course_id,
            "titre": "Nouvelle leçon",
            "ordre": 2,
            "contenu_texte": f'<img src="/api/ged/media/{add_media_id}">',
        },
    )
    assert added.status_code == 201, added.text
    assert (config.MEDIA_ROOT / f"{add_media_id}.png").read_bytes() == b"added image"
    assert ged_client.get(f"/api/ged/media/{add_media_id}").status_code == 200


def test_ged_refuse_un_media_au_dessus_de_la_limite(
    ged_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(config, "MAX_MEDIA_SIZE", 4)

    response = ged_client.post(
        "/api/ged/media",
        files={"file": ("trop-grand.mp4", b"12345", "video/mp4")},
    )

    assert response.status_code == 413
    assert list(config.MEDIA_ROOT.glob("*.mp4")) == []
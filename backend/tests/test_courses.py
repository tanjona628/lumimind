import asyncio
import base64
from collections.abc import Iterator
from io import BytesIO
from types import SimpleNamespace
import zipfile

import pytest
import pymupdf
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.base import Base, obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import decode_access_token, get_roles
from app.main import app
from app.models.entities import (
    CourseValidation,
    CourseVersion,
    Quiz,
    Role,
    Survey,
    TrainingSession,
    User,
    UserRoleAssignment,
    UserRole,
)
from app.models.plpf import Fonction, LigneProduction, Plan, Processus
from app.routers.courses import cours as courses_router
from app.services.courses import (
    course_docx,
    course_office_storage,
    course_pdf_crop,
    course_pdf_storage,
)
from app.services.courses.course_service import CourseService
from app.services.courses.course_pdf_crop import _tableau_textuel_coherent
from app.services.identity import keycloak as keycloak_service
from app.services.integrations.plpf_references import ADMINISTRATION_LINES
from app.services.storage import object_storage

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
    app.dependency_overrides[obtenir_session_gpao_optionnelle] = lambda: None
    app.dependency_overrides[decode_access_token] = lambda: dict(JETON)
    app.dependency_overrides[get_roles] = lambda: ["manager"]

    with sessions() as session:
        session.add(Processus(id="processus-local", source_gpao_id="p", code="P1", libelle="Production"))
        session.add(
            Processus(
                id="processus-administration",
                source_gpao_id="admin-source",
                code="ADMIN",
                libelle="Administration",
            )
        )
        session.add(
            Processus(
                id="processus-hors-perimetre",
                source_gpao_id="other-source",
                code="OTHER",
                libelle="Autre processus",
            )
        )
        session.flush()
        admin_line_code, admin_line_label = ADMINISTRATION_LINES[0]
        session.add_all(
            [
                LigneProduction(
                    id="ligne-locale",
                    processus_id="processus-local",
                    source_gpao_id="l",
                    code="L1",
                    libelle="Ligne",
                ),
                LigneProduction(
                    id="ligne-autre",
                    processus_id="processus-local",
                    source_gpao_id="l2",
                    code="L2",
                    libelle="Autre ligne",
                ),
                LigneProduction(
                    id="ligne-administration",
                    processus_id="processus-administration",
                    source_gpao_id=admin_line_code,
                    code=admin_line_code,
                    libelle=admin_line_label,
                ),
            ]
        )
        session.flush()
        session.add_all(
            [
                Plan(id="plan-local", ligne_id="ligne-locale", source_gpao_id="pl", code="PL1", libelle="Plan"),
                Plan(
                    id="plan-local-alternatif",
                    ligne_id="ligne-locale",
                    source_gpao_id="pl-local-alt",
                    code="PL1B",
                    libelle="Autre plan sur la ligne",
                ),
                Plan(id="plan-autre", ligne_id="ligne-autre", source_gpao_id="pl2", code="PL2", libelle="Autre plan"),
            ]
        )
        session.flush()
        session.add_all(
            [
                Fonction(id="fonction-locale", plan_id="plan-local", source_gpao_id="f", code="F1", libelle="Fonction"),
                Fonction(
                    id="fonction-locale-alternative",
                    plan_id="plan-local-alternatif",
                    source_gpao_id="f-local-alt",
                    code="F1B",
                    libelle="Autre fonction sur la ligne",
                ),
                Fonction(id="fonction-autre", plan_id="plan-autre", source_gpao_id="f2", code="F2", libelle="Autre fonction"),
            ]
        )
        admin_role = Role(code="admin")
        session.add(admin_role)
        session.flush()
        session.add_all(
            [
                User(
                    id="delegated-admin",
                    keycloak_subject="delegated-admin-subject",
                    nom="Administrateur délégué",
                    email="delegated.admin@example.test",
                    roles=[UserRole(role=admin_role)],
                ),
                User(
                    id="other-admin",
                    keycloak_subject="other-admin-subject",
                    nom="Autre administrateur",
                    email="other.admin@example.test",
                    roles=[UserRole(role=admin_role)],
                ),
            ]
        )
        session.add_all(
            [
                UserRoleAssignment(
                    matricule="manager.test",
                    role_code="manager",
                    processus_id="processus-local",
                    ligne_id="ligne-locale",
                ),
                UserRoleAssignment(
                    matricule="manager.test",
                    role_code="manager",
                    processus_id="processus-administration",
                    ligne_id="ligne-administration",
                ),
            ]
        )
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
    assert course["statut"] == "VALIDE_N1"
    # Le backend déduit l'auteur du jeton et provisionne l'utilisateur local.
    assert course["cree_par"]

    mine = cours_client.get("/api/courses/my-courses")
    assert mine.status_code == 200, mine.text
    assert [item["id"] for item in mine.json()] == [course["id"]]


def test_document_cours_televerse_depuis_minio_est_telechargeable(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Document MinIO", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    pdf_bytes = b"%PDF-1.7\nDocument de test"

    uploaded = cours_client.post(
        f"/api/courses/{course_id}/documents",
        data={"document_format": "pdf", "source_modules_json": "[]"},
        files={"file": ("support.pdf", pdf_bytes, "application/pdf")},
    )
    assert uploaded.status_code == 201, uploaded.text

    downloaded = cours_client.get(uploaded.json()["url"])

    assert downloaded.status_code == 200
    assert downloaded.content == pdf_bytes
    assert downloaded.headers["content-type"] == "application/pdf"


def test_manager_cannot_create_course_outside_assigned_process(cours_client: TestClient):
    response = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours hors périmètre",
            "processus_id": "processus-hors-perimetre",
        },
    )

    assert response.status_code == 403
    assert "périmètre" in response.json()["detail"]


def test_manager_course_scope_uses_process_and_line_not_plan_or_function(
    cours_client: TestClient,
):
    allowed = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours sur une autre classification",
            "processus_id": "processus-local",
            "ligne_id": "ligne-locale",
            "plan_id": "plan-local-alternatif",
            "fonction_id": "fonction-locale-alternative",
        },
    )
    assert allowed.status_code == 201, allowed.text

    denied = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours sur une autre ligne",
            "processus_id": "processus-local",
            "ligne_id": "ligne-autre",
            "plan_id": "plan-autre",
            "fonction_id": "fonction-autre",
        },
    )
    assert denied.status_code == 403


def test_administrateur_delegue_peut_gerer_son_cours_uniquement(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours délégué", "description": "Test", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]

    delegated = cours_client.put(
        f"/api/courses/{course_id}",
        json={"administrateur_delegue_id": "delegated-admin"},
    )
    assert delegated.status_code == 200, delegated.text

    app.dependency_overrides[decode_access_token] = lambda: {
        **JETON,
        "sub": "delegated-admin-subject",
    }
    app.dependency_overrides[get_roles] = lambda: ["admin"]
    assert cours_client.get(f"/api/courses/{course_id}").status_code == 200
    updated = cours_client.put(
        f"/api/courses/{course_id}",
        json={"titre": "Modifié par l'administrateur"},
    )
    assert updated.status_code == 200, updated.text
    submitted = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert submitted.status_code == 200, submitted.text
    validated = cours_client.post(f"/api/courses/{course_id}/valider")
    assert validated.status_code == 200, validated.text

    app.dependency_overrides[decode_access_token] = lambda: {
        **JETON,
        "sub": "other-admin-subject",
    }
    assert cours_client.get(f"/api/courses/{course_id}").status_code == 404
    denied = cours_client.put(
        f"/api/courses/{course_id}",
        json={"titre": "Modification interdite"},
    )
    assert denied.status_code == 403
    denied_delete = cours_client.delete(f"/api/courses/{course_id}")
    assert denied_delete.status_code == 403


def test_extraction_html_rognage_pdf_retourne_du_contenu_semantique_editable(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=300, height=300)
    page.insert_text((30, 40), "Titre", fontsize=20, fontname="hebo")
    page.insert_text((30, 80), "Texte du rognage", fontsize=14)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/crop-html",
        params={"page_number": 1, "x": 0, "y": 0, "width": 0.5, "height": 0.5},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<h2><strong>Titre</strong></h2>" in html
    assert "<p>Texte du rognage</p>" in html
    assert 'class="pdf-crop-page"' not in html
    assert "position:absolute" not in html
    assert "width:150.00pt" not in html
    assert "Texte du rognage" in html


def test_extraction_html_rognage_pdf_preserve_les_tableaux_comme_tableaux(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=300, height=300)
    page.insert_text((30, 45), "Avant le tableau", fontsize=14)
    for x in (30, 130, 230):
        page.draw_line((x, 80), (x, 170))
    for y in (80, 120, 170):
        page.draw_line((30, y), (230, y))
    page.insert_text((38, 105), "Nom", fontsize=10)
    page.insert_text((138, 105), "Valeur", fontsize=10)
    page.insert_text((38, 155), "R&D", fontsize=10)
    page.insert_text((138, 155), "42", fontsize=10)
    page.insert_text((30, 205), "Après le tableau", fontsize=14)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/crop-html",
        params={"page_number": 1, "x": 0, "y": 0, "width": 1, "height": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<table><thead><tr><th>Nom</th><th>Valeur</th></tr></thead>" in html
    assert "<tbody><tr><td>R&amp;D</td><td>42</td></tr></tbody></table>" in html
    assert html.count("<table>") == 1
    assert html.index("Avant le tableau") < html.index("<table>") < html.index("Après le tableau")
    assert html.count("R&amp;D") == 1


def test_extraction_html_rognage_retourne_le_tableau_entier_si_zone_partielle(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    for x in (30, 130, 230):
        page.draw_line((x, 60), (x, 140))
    for y in (60, 100, 140):
        page.draw_line((30, y), (230, y))
    page.insert_text((38, 85), "Nom", fontsize=10)
    page.insert_text((138, 85), "Valeur", fontsize=10)
    page.insert_text((38, 125), "Alpha", fontsize=10)
    page.insert_text((138, 125), "42", fontsize=10)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/crop-html",
        params={"page_number": 1, "x": 0.075, "y": 0.2, "width": 0.25, "height": 0.45},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<th>Nom</th><th>Valeur</th>" in html
    assert "<tr><td>Alpha</td><td>42</td></tr>" in html


def test_analyse_pdf_propose_tableaux_et_figures_avec_apercus(cours_client: TestClient):
    document = pymupdf.open()
    illustration = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 80, 60), False)
    illustration.clear_with(220)
    for page_number in (1, 2):
        page = document.new_page(width=500, height=300)
        page.insert_text((170, 25), "Banque", fontsize=10)
        for x in (100, 196, 292):
            page.draw_line((x, 40), (x, 130))
        for y in (40, 85, 130):
            page.draw_line((100, y), (292, y))
        page.insert_text((108, 68), "Nom", fontsize=10)
        page.insert_text((204, 68), "Valeur", fontsize=10)
        page.insert_text((108, 112), "Alpha", fontsize=10)
        page.insert_text((204, 112), "42", fontsize=10)
        page.insert_image(
            pymupdf.Rect(360, 50, 480, 140),
            stream=illustration.tobytes("png"),
        )
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/visual-candidates",
        params={"page_start": 2, "page_end": 2},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    candidates = response.json()["candidates"]
    assert {candidate["type"] for candidate in candidates} == {"tableau", "figure"}
    assert {candidate["page"] for candidate in candidates} == {2}
    assert all(0 <= candidate["x"] <= 1 for candidate in candidates)
    assert all(0 < candidate["width"] <= 1 for candidate in candidates)
    tableau = next(candidate for candidate in candidates if candidate["type"] == "tableau")
    assert "<table>" in tableau["contenu_html"]
    assert "<td>Nom</td>" in tableau["contenu_html"]
    assert "<td>Alpha</td>" in tableau["contenu_html"]
    assert "Banque" in tableau["contenu_html"]
    assert tableau["y"] < 0.1
    assert tableau["x"] > 0
    assert tableau["width"] < 1
    apercu = base64.b64decode(tableau["image_base64"])
    assert apercu.startswith(b"\x89PNG\r\n\x1a\n")


def test_analyse_pdf_preserve_les_cellules_fusionnees_pour_editeur(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=800, height=400)
    for y in (100, 145, 190, 235):
        page.draw_line((100, y), (700, y))
    for x in (100, 400, 700):
        page.draw_line((x, 100), (x, 235))
    for x in (200, 600):
        page.draw_line((x, 145), (x, 235))
    page.insert_text((300, 88), "Banque", fontsize=12)
    page.insert_text((120, 132), "Actif", fontsize=12)
    page.insert_text((420, 132), "Passif", fontsize=12)
    page.insert_text((110, 177), "1 000", fontsize=12)
    page.insert_text((210, 177), "Billets", fontsize=12)
    page.insert_text((410, 177), "5 000", fontsize=12)
    page.insert_text((110, 222), "4 000", fontsize=12)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/visual-candidates",
        params={"page_start": 1, "page_end": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    tableau = next(
        candidate
        for candidate in response.json()["candidates"]
        if candidate["type"] == "tableau"
    )
    html = tableau["contenu_html"]
    assert "<caption>Banque</caption>" in html
    assert '<td colspan="2">Actif</td>' in html
    assert '<td colspan="2">Passif</td>' in html
    assert "<td>1 000</td><td>Billets</td><td>5 000</td>" in html
    assert "<td>4 000</td>" in html


def test_admin_createur_peut_enregistrer_et_relire_son_xlsx_sans_delegation(
    cours_client: TestClient,
):
    app.dependency_overrides[decode_access_token] = lambda: {
        **JETON,
        "sub": "delegated-admin-subject",
        "preferred_username": "delegated.admin",
        "email": "delegated.admin@example.test",
    }
    app.dependency_overrides[get_roles] = lambda: ["admin"]
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours Excel créé par un admin", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]

    workbook = BytesIO()
    with zipfile.ZipFile(workbook, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("xl/workbook.xml", "<workbook/>")
    uploaded = cours_client.post(
        f"/api/courses/{course_id}/xlsx",
        files={
            "file": (
                "support.xlsx",
                workbook.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )

    assert uploaded.status_code == 200, uploaded.text
    assert cours_client.get(f"/api/courses/{course_id}/xlsx").status_code == 200
    updated = cours_client.put(
        f"/api/courses/{course_id}",
        json={"titre": "Cours Excel modifié"},
    )
    assert updated.status_code == 200, updated.text
    deleted = cours_client.delete(f"/api/courses/{course_id}")
    assert deleted.status_code == 200, deleted.text


def test_extraction_html_rognage_pdf_reconnait_un_tableau_sans_bordures(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    for y, gauche, droite in [
        (60, "Nom", "Valeur"),
        (100, "Alpha", "42"),
        (140, "Beta", "73"),
    ]:
        page.insert_text((40, y), gauche, fontsize=11)
        page.insert_text((220, y), droite, fontsize=11)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/crop-html",
        params={"page_number": 1, "x": 0, "y": 0, "width": 1, "height": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<table><thead><tr><th>Nom</th><th>Valeur</th></tr></thead>" in html
    assert "<tr><td>Alpha</td><td>42</td></tr>" in html
    assert "<tr><td>Beta</td><td>73</td></tr>" in html
    assert "<td></td>" not in html


def test_detection_textuelle_rejette_une_colonne_qui_coupe_un_mot():
    document = pymupdf.open()
    page = document.new_page(width=200, height=100)
    page.insert_text((30, 50), "questions", fontsize=12)
    x0, y0, x1, y1, *_ = page.get_text("words")[0]
    frontiere = (x0 + x1) / 2
    table = SimpleNamespace(
        bbox=(x0, y0, x1 + 30, y1),
        rows=[
            SimpleNamespace(
                cells=[
                    (x0, y0, frontiere, y1),
                    (frontiere, y0, x1 + 30, y1),
                ],
            ),
        ],
    )

    assert not _tableau_textuel_coherent(page, table)

    table.rows[0].cells = [
        (x0, y0, x1 + 10, y1),
        (x1 + 10, y0, x1 + 30, y1),
    ]
    assert _tableau_textuel_coherent(page, table)
    document.close()


def test_extraction_html_rognage_pdf_retablit_les_espaces_visuels_dans_les_cellules(
    cours_client: TestClient,
):
    document = pymupdf.open()
    page = document.new_page(width=300, height=180)
    for x in (30, 130, 230):
        page.draw_line((x, 80), (x, 170))
    for y in (80, 120, 170):
        page.draw_line((30, y), (230, y))
    page.insert_text((38, 105), "Nom", fontsize=10)
    page.insert_text((138, 105), "Valeur", fontsize=10)
    page.insert_text((38, 155), "Menu", fontsize=10)
    position_mot_suivant = (
        38 + pymupdf.get_text_length("Menu", fontname="helv", fontsize=10) + 1.5
    )
    page.insert_text((position_mot_suivant, 155), "propre", fontsize=10)
    page.insert_text((138, 155), "42", fontsize=10)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/crop-html",
        params={"page_number": 1, "x": 0, "y": 0, "width": 1, "height": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<tr><td>Menu propre</td><td>42</td></tr>" in html


def test_extraction_html_intervalle_pdf_preserve_les_listes_sans_detecter_de_tableau(
    cours_client: TestClient,
):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    page.insert_text((40, 45), "Consignes de sécurité", fontsize=16)
    page.insert_text((40, 85), "- Porter les équipements de protection", fontsize=11)
    page.insert_text((40, 115), "- Vérifier la zone avant intervention", fontsize=11)
    page.insert_text((40, 155), "Responsable", fontsize=11)
    page.insert_text((220, 155), "Opérateur", fontsize=11)
    page.insert_text((40, 195), "Action", fontsize=11)
    page.insert_text((220, 195), "Contrôle", fontsize=11)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/page-text-html",
        params={"page_number": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<ul><li>Porter les équipements de protection</li><li>Vérifier la zone avant intervention</li></ul>" in html
    assert "<table" not in html
    assert "Responsable" in html
    assert "Opérateur" in html
    assert "Action" in html
    assert "Contrôle" in html


def test_extraction_html_reconstruit_paragraphes_titres_et_code(cours_client: TestClient):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    page.insert_text((40, 35), "Cette phrase se termine par le mot", fontsize=11)
    page.insert_text((40, 49), "suivant sans ponctuation.", fontsize=11)
    page.insert_text((40, 85), "2.1. Principes de base", fontsize=11)
    page.insert_text((40, 110), "2.1.1. Exemple pratique", fontsize=11)
    page.insert_text((40, 150), ">>> print('salut')", fontname="cour", fontsize=10)
    page.insert_text((40, 165), "Traceback (most recent call last):", fontname="cour", fontsize=10)
    page.insert_text((40, 180), '  File "<stdin>", line 1', fontname="cour", fontsize=10)
    page.insert_text((40, 195), "NameError: name is not defined", fontname="cour", fontsize=10)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/page-text-html",
        params={"page_number": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<p>Cette phrase se termine par le mot suivant sans ponctuation.</p>" in html
    assert "<h3>2.1. Principes de base</h3>" in html
    assert "<h4>2.1.1. Exemple pratique</h4>" in html
    assert "<pre><code>&gt;&gt;&gt; print(&#x27;salut&#x27;)" in html
    assert "File &quot;&lt;stdin&gt;&quot;, line 1" in html
    assert "NameError: name is not defined</code></pre>" in html


def test_extraction_html_plage_pdf_retourne_chaque_page_une_seule_fois(cours_client: TestClient):
    document = pymupdf.open()
    document.new_page().insert_text((40, 50), "Texte page un")
    document.new_page().insert_text((40, 50), "Texte page deux")
    document.new_page().insert_text((40, 50), "Texte page trois")
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/pages-text-html",
        params={"page_start": 2, "page_end": 3},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    assert [page["numero"] for page in response.json()["pages"]] == [2, 3]
    assert "Texte page deux" in response.json()["pages"][0]["html"]
    assert "Texte page trois" in response.json()["pages"][1]["html"]
    assert "Texte page un" not in response.text


def test_extraction_pages_pdf_selectionnees_ne_scane_les_marges_quune_fois(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    document = pymupdf.open()
    document.new_page().insert_text((40, 50), "Texte page un")
    document.new_page().insert_text((40, 50), "Texte page deux")
    document.new_page().insert_text((40, 50), "Texte page trois")
    pdf_bytes = document.tobytes()
    document.close()
    pages_scanees = []

    def compter_scan_marges(pages):
        pages_scanees.append(len(pages))
        return set()

    monkeypatch.setattr(course_pdf_crop, "_textes_repetes_de_marge", compter_scan_marges)
    response = cours_client.post(
        "/api/courses/pdf/selected-pages-text-html",
        params=[("page_numbers", "3"), ("page_numbers", "1")],
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    assert [page["numero"] for page in response.json()["pages"]] == [3, 1]
    assert "Texte page trois" in response.json()["pages"][0]["html"]
    assert "Texte page un" in response.json()["pages"][1]["html"]
    assert pages_scanees == [3]


def test_extraction_html_intervalle_pdf_preserve_les_puces_suivies_de_continuations(
    cours_client: TestClient,
):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    page.insert_text((40, 45), "- Concevoir des tarifs clairs et justes", fontsize=11)
    page.insert_text((55, 65), "Companies must announce prices in advance.", fontsize=11)
    page.insert_text((40, 100), "- Informer les clients des avantages", fontsize=11)
    page.insert_text((55, 120), "Communication must be transparent.", fontsize=11)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/page-text-html",
        params={"page_number": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert "<ul><li>Concevoir des tarifs clairs et justes</li></ul>" in html
    assert "<ul><li>Informer les clients des avantages</li></ul>" in html
    assert "Companies must announce prices in advance." in html
    assert "Communication must be transparent." in html


def test_extraction_html_intervalle_pdf_ne_reproduit_pas_les_paragraphes_dupliques(
    cours_client: TestClient,
):
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    page.insert_text((40, 60), "Paragraphe présent dans le PDF", fontsize=11)
    page.insert_text((40, 100), "Autre paragraphe", fontsize=11)
    page.insert_text((40, 140), "Paragraphe présent dans le PDF", fontsize=11)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/page-text-html",
        params={"page_number": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    html = response.json()["html"]
    assert html.count("Paragraphe présent dans le PDF") == 1
    assert html.count("Autre paragraphe") == 1


def test_extraction_html_intervalle_pdf_elimine_le_texte_superpose_au_meme_endroit(
    cours_client: TestClient,
):
    document = pymupdf.open()
    page = document.new_page(width=400, height=160)
    page.insert_text((40, 60), "Texte superposé une seule fois", fontsize=11)
    page.insert_text((40, 60), "Texte superposé une seule fois", fontsize=11)
    pdf_bytes = document.tobytes()
    document.close()

    response = cours_client.post(
        "/api/courses/pdf/page-text-html",
        params={"page_number": 1},
        files={"file": ("source.pdf", pdf_bytes, "application/pdf")},
    )

    assert response.status_code == 200, response.text
    assert response.json()["html"].count("Texte superposé une seule fois") == 1


def test_lignes_administration_sont_locales_idempotentes_et_utilisables_pour_un_cours(
    cours_client: TestClient,
):
    params = {"processus_id": "processus-administration"}
    first = cours_client.get("/api/parametrage/lignes-production", params=params)
    second = cours_client.get("/api/parametrage/lignes-production", params=params)

    assert first.status_code == 200, first.text
    assert [line["label"] for line in first.json()] == [
        "Approvisionnement",
        "Comptabilité",
        "Facturation",
    ]
    assert [line["id"] for line in second.json()] == [line["id"] for line in first.json()]

    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours Administration",
            "processus_id": "processus-administration",
            "ligne_id": first.json()[0]["id"],
        },
    )

    assert created.status_code == 201, created.text
    assert created.json()["ligne_id"] == first.json()[0]["id"]
    assert created.json()["plan_id"] is None
    assert created.json()["fonction_id"] is None
    detail = cours_client.get(f"/api/courses/{created.json()['id']}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["processus_label"] == "Administration"


def test_creation_cours_administration_exige_une_ligne(cours_client: TestClient):
    response = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours Administration sans ligne",
            "processus_id": "processus-administration",
        },
    )

    assert response.status_code == 400
    assert "ligne est obligatoire" in response.json()["detail"]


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


def test_cours_sert_le_pdf_depuis_la_ged(
    cours_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    pdf_url = (
        "http://192.168.12.172:3000/ged/open-files/uploads%2FDOCUMENTS%2Fformation.pdf"
    )
    pdf_bytes = b"%PDF-1.7\nGED PDF content"
    urls_recues: list[str] = []

    async def telecharger_pdf(url: str) -> tuple[bytes, str]:
        urls_recues.append(url)
        return pdf_bytes, "application/pdf"

    monkeypatch.setattr(courses_router, "telecharger_document_ged", telecharger_pdf)
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Support GED", **PLPF_LOCAL, "pdf_url": pdf_url},
    )
    assert created.status_code == 201, created.text

    downloaded = cours_client.get(f"/api/courses/{created.json()['id']}/pdf")

    assert downloaded.status_code == 200, downloaded.text
    assert downloaded.content == pdf_bytes
    assert downloaded.headers["content-type"] == "application/pdf"
    assert downloaded.headers["content-disposition"] == "inline"
    assert urls_recues == [pdf_url]


def test_cours_stocke_et_sert_le_pdf_televerse(
    cours_client: TestClient,
):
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


def test_cours_stocke_et_sert_le_docx_sans_conversion(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Support DOCX", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]

    document_buffer = BytesIO()
    document = Document()
    document.add_paragraph("Contenu DOCX")
    document.save(document_buffer)
    docx_bytes = document_buffer.getvalue()
    uploaded = cours_client.post(
        f"/api/courses/{course_id}/docx",
        files={"file": ("formation.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )

    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["pdf_url"] is None
    assert uploaded.json()["docx_url"] == f"/api/courses/{course_id}/docx"
    downloaded = cours_client.get(uploaded.json()["docx_url"])
    assert downloaded.status_code == 200
    assert downloaded.content == docx_bytes

    fetched = cours_client.get(f"/api/courses/{course_id}")
    assert fetched.status_code == 200
    assert fetched.json()["docx_url"] == f"/api/courses/{course_id}/docx"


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


def test_creation_production_exige_ligne_et_plan_mais_pas_fonction(cours_client: TestClient):
    sans_fonction = cours_client.post(
        "/api/courses",
        json={"titre": "Cours sans fonction", **{**PLPF_LOCAL, "fonction_id": None}},
    )

    assert sans_fonction.status_code == 201, sans_fonction.text
    assert sans_fonction.json()["fonction_id"] is None

    sans_plan = cours_client.post(
        "/api/courses",
        json={"titre": "Cours sans plan", **{**PLPF_LOCAL, "plan_id": None}},
    )
    assert sans_plan.status_code == 400
    assert "ligne et le plan" in sans_plan.json()["detail"]

    sans_ligne = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours sans ligne",
            **{**PLPF_LOCAL, "ligne_id": None, "fonction_id": None},
        },
    )
    assert sans_ligne.status_code == 400
    assert "ligne et le plan" in sans_ligne.json()["detail"]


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


def test_resout_une_fonction_locale_dont_le_parent_est_desynchronise(
    tmp_path, monkeypatch: pytest.MonkeyPatch
):
    engine = create_engine(f"sqlite:///{tmp_path / 'plpf-reference-test.db'}")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    with sessions() as session:
        processus = Processus(
            id="processus", source_gpao_id="p", code="P", libelle="Production"
        )
        ligne = LigneProduction(
            id="ligne", processus_id=processus.id, source_gpao_id="l", code="L", libelle="Ligne"
        )
        plan = Plan(
            id="plan-courant",
            ligne_id=ligne.id,
            source_gpao_id="pl",
            code="PL",
            libelle="Plan courant",
        )
        plan_stale = Plan(
            id="plan-stale",
            ligne_id=ligne.id,
            source_gpao_id="pl-stale",
            code="PLS",
            libelle="Ancien plan",
        )
        fonction = Fonction(
            id="fonction",
            plan_id=plan_stale.id,
            source_gpao_id="f",
            code="F",
            libelle="Fonction",
        )
        session.add_all([processus, ligne, plan, plan_stale, fonction])
        session.flush()

        def resynchroniser_reference(db, gpao, key, source_id, parent):
            assert (gpao, key, source_id, parent) == (
                "gpao",
                "fonction",
                "f",
                plan,
            )
            fonction.plan_id = parent.id
            db.flush()
            return fonction

        monkeypatch.setattr(
            "app.services.courses.course_service.sync_reference",
            resynchroniser_reference,
        )

        resultat = CourseService._resolve_reference(
            session, "gpao", Fonction, "fonction", "f", plan
        )

        assert resultat is fonction
        assert fonction.plan_id == plan.id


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
                    "page_pdf_fin": 12,
                    "lecons": [
                        {
                            "titre": "Chapitre 1",
                            "page_pdf": 7,
                            "page_pdf_fin": 10,
                            "sous_chapitres": [
                                {
                                    "titre": "Sous-chapitre 1.1",
                                    "page_pdf": 9,
                                    "page_pdf_fin": 9,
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
    assert module["page_pdf_fin"] == 12
    assert chapter["page_pdf"] == 7
    assert chapter["page_pdf_fin"] == 10
    assert subchapter["page_pdf"] == 9
    assert subchapter["page_pdf_fin"] == 9
    assert subchapter["parent_id"] == chapter["id"]

    fetched = cours_client.get(f"/api/courses/{created.json()['id']}")
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["modules"][0]["lecons"][0]["sous_chapitres"][0]["contenu_texte"] == (
        "Contenu du sous-chapitre"
    )


def test_apercu_contenu_module_restitue_ses_sources_et_leurs_references(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours source DOCX",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Module ciblé",
                    "ordre": 1,
                    "page_pdf": 2,
                    "contenu_texte": "<p>Introduction du module</p>",
                    "lecons": [
                        {
                            "titre": "Leçon 1",
                            "ordre": 1,
                            "page_pdf": 3,
                            "contenu_texte": "<p>Texte de la leçon</p>",
                            "sous_chapitres": [
                                {
                                    "titre": "Sous-leçon",
                                    "page_pdf": 4,
                                    "contenu_texte": "<p>Texte imbriqué</p>",
                                }
                            ],
                        }
                    ],
                },
                {
                    "titre": "Module suivant",
                    "ordre": 2,
                    "page_pdf": 8,
                    "lecons": [
                        {"titre": "Leçon hors module", "ordre": 1, "contenu_texte": "Ne pas inclure"}
                    ],
                },
            ],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    module = course["modules"][0]
    object_storage.put_bytes(
        course_docx.course_docx_key(course["id"]),
        b"docx placeholder",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )

    response = cours_client.get(
        f"/api/courses/{course['id']}/modules/{module['id']}/content-preview"
    )

    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["cours_titre"] == "Cours source DOCX"
    assert preview["module_titre"] == "Module ciblé"
    assert preview["document_type"] == "DOCX"
    assert preview["document_disponible"] is True
    assert (preview["page_debut"], preview["page_fin"]) == (2, 7)
    assert preview["etat_contenu"] == "texte_stocke_disponible"
    assert [(source["type"], source["titre"], source["page_pdf"]) for source in preview["sources"]] == [
        ("module", "Module ciblé", 2),
        ("lecon", "Leçon 1", 3),
        ("lecon", "Sous-leçon", 4),
    ]
    assert [source["contenu_texte"] for source in preview["sources"]] == [
        "<p>Introduction du module</p>",
        "<p>Texte de la leçon</p>",
        "<p>Texte imbriqué</p>",
    ]
    assert "Ne pas inclure" not in response.text


def test_apercu_module_pdf_signale_que_le_texte_nest_pas_extrait(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours source PDF",
            **PLPF_LOCAL,
            "modules": [{"titre": "Module PDF", "ordre": 1, "page_pdf": 2, "lecons": []}],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    module = course["modules"][0]
    document = pymupdf.open()
    document.new_page()
    document.new_page()
    pdf_bytes = document.tobytes()
    document.close()
    object_storage.put_bytes(
        course_pdf_storage.course_pdf_key(course["id"]),
        pdf_bytes,
        "application/pdf",
    )

    response = cours_client.get(
        f"/api/courses/{course['id']}/modules/{module['id']}/content-preview"
    )

    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["document_type"] == "PDF"
    assert preview["document_disponible"] is True
    assert preview["page_debut"] == 2
    assert preview["page_fin"] == 2
    assert preview["pages_pdf_analysees"] == [2]
    assert preview["pages_pdf_sans_texte"] == [2]
    assert preview["etat_contenu"] == "pdf_sans_texte_exploitable"
    assert preview["sources"] == [
        {
            "type": "module",
            "id": module["id"],
            "titre": "Module PDF",
            "page_pdf": 2,
            "contenu_texte": None,
        }
    ]


def test_apercu_module_docx_extrait_le_contenu_et_les_tableaux_du_module(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours DOCX",
            **PLPF_LOCAL,
            "modules": [
                {"titre": "Module sécurité", "ordre": 1, "lecons": []},
                {"titre": "Module intervention", "ordre": 2, "lecons": []},
            ],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    module = course["modules"][0]
    document = Document()
    document.add_paragraph("Module sécurité", style="Heading 1")
    document.add_paragraph("Introduction à la sécurité.", style="Normal")
    document.add_paragraph("Équipements de protection", style="Heading 2")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Danger"
    table.cell(0, 1).text = "Protection"
    document.add_paragraph("Module intervention", style="Heading 1")
    document.add_paragraph("Contenu à ne pas inclure.", style="Normal")
    docx_bytes = BytesIO()
    document.save(docx_bytes)
    object_storage.put_bytes(
        course_docx.course_docx_key(course["id"]),
        docx_bytes.getvalue(),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )

    response = cours_client.get(
        f"/api/courses/{course['id']}/modules/{module['id']}/content-preview"
    )

    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["document_type"] == "DOCX"
    assert preview["etat_contenu"] == "texte_docx_extrait"
    docx_sources = [
        source for source in preview["sources"] if source["type"].startswith("docx_")
    ]
    assert [source["titre"] for source in docx_sources] == [
        "Module sécurité",
        "Équipements de protection",
    ]
    assert "Introduction à la sécurité." in (docx_sources[1]["contenu_texte"] or "")
    assert "Danger | Protection" in (docx_sources[1]["contenu_texte"] or "")
    assert "Contenu à ne pas inclure." not in response.text


def test_apercu_module_extrait_le_texte_pdf_jusqua_la_page_precedant_le_module_suivant(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours PDF multi-modules",
            **PLPF_LOCAL,
            "modules": [
                {"titre": "Premier module", "ordre": 1, "page_pdf": 2, "lecons": []},
                {"titre": "Module suivant", "ordre": 2, "page_pdf": 4, "lecons": []},
            ],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    module = course["modules"][0]
    document = pymupdf.open()
    document.new_page().insert_text((72, 72), "Page hors du module")
    document.new_page().insert_text((72, 72), "Texte de la page deux")
    document.new_page()
    document.new_page().insert_text((72, 72), "Texte du module suivant")
    pdf_bytes = document.tobytes()
    document.close()
    object_storage.put_bytes(
        course_pdf_storage.course_pdf_key(course["id"]),
        pdf_bytes,
        "application/pdf",
    )

    response = cours_client.get(
        f"/api/courses/{course['id']}/modules/{module['id']}/content-preview"
    )

    assert response.status_code == 200, response.text
    preview = response.json()
    assert (preview["page_debut"], preview["page_fin"]) == (2, 3)
    assert preview["pages_pdf_analysees"] == [2, 3]
    assert preview["pages_pdf_sans_texte"] == [3]
    assert preview["etat_contenu"] == "texte_pdf_extrait"
    pdf_sources = [source for source in preview["sources"] if source["type"] == "page_pdf"]
    assert pdf_sources == [
        {
            "type": "page_pdf",
            "id": "pdf-page-2",
            "titre": "Page 2",
            "page_pdf": 2,
            "contenu_texte": "Texte de la page deux",
        }
    ]
    assert "Texte du module suivant" not in response.text


def test_apercu_module_refuse_un_module_dun_autre_cours(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours A",
            **PLPF_LOCAL,
            "modules": [{"titre": "Module A", "ordre": 1, "lecons": []}],
        },
    )
    other = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours B",
            **PLPF_LOCAL,
            "modules": [{"titre": "Module B", "ordre": 1, "lecons": []}],
        },
    )
    assert created.status_code == 201, created.text
    assert other.status_code == 201, other.text

    response = cours_client.get(
        f"/api/courses/{created.json()['id']}/modules/{other.json()['modules'][0]['id']}/content-preview"
    )

    assert response.status_code == 404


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


def test_suppression_cours_efface_les_quiz_associes(cours_client: TestClient):
    created = cours_client.post(
        "/api/courses",
        json={
            "titre": "Cours avec quiz",
            **PLPF_LOCAL,
            "modules": [
                {
                    "titre": "Module avec quiz",
                    "ordre": 1,
                    "lecons": [{"titre": "Leçon avec quiz", "ordre": 1}],
                }
            ],
        },
    )
    assert created.status_code == 201, created.text
    course = created.json()
    course_id = course["id"]
    module_id = course["modules"][0]["id"]
    lesson_id = course["modules"][0]["lecons"][0]["id"]
    quiz_ids = ["quiz-cours-a-supprimer", "quiz-module-a-supprimer", "quiz-lecon-a-supprimer"]

    session_factory = app.dependency_overrides[obtenir_session]
    with next(session_factory()) as db:
        for quiz_id, association in zip(
            quiz_ids,
            [
                {"cours_id": course_id},
                {"module_id": module_id},
                {"lecon_id": lesson_id},
            ],
        ):
            db.add(
                Quiz(
                    id=quiz_id,
                    titre="Quiz du cours",
                    cree_par=course["cree_par"],
                    **association,
                )
            )
        db.commit()

    deleted = cours_client.delete(f"/api/courses/{course_id}")

    assert deleted.status_code == 200, deleted.text
    with next(session_factory()) as db:
        assert all(db.get(Quiz, quiz_id) is None for quiz_id in quiz_ids)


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


def test_sauvegarde_et_modification_du_cours_sont_automatiquement_validees(
    cours_client: TestClient,
):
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
    assert created.json()["statut"] == "VALIDE_N1"

    lesson_update = cours_client.put(
        f"/api/courses/{course_id}/lessons/{lesson_id}",
        json={"contenu_texte": "Contenu v2"},
    )
    assert lesson_update.status_code == 200, lesson_update.text
    updated_course = cours_client.get(f"/api/courses/{course_id}")
    assert updated_course.json()["statut"] == "VALIDE_N1"

    updated = cours_client.put(f"/api/courses/{course_id}", json={"titre": "Cours v2"})
    assert updated.status_code == 200, updated.text
    assert updated.json()["statut"] == "VALIDE_N1"


def test_admin_peut_demander_une_correction_pour_un_cours_soumis(
    cours_client: TestClient,
):
    created = cours_client.post(
        "/api/courses",
        json={"titre": "Cours à corriger", **PLPF_LOCAL},
    )
    assert created.status_code == 201, created.text
    course_id = created.json()["id"]
    delegated = cours_client.put(
        f"/api/courses/{course_id}",
        json={"administrateur_delegue_id": "delegated-admin"},
    )
    assert delegated.status_code == 200, delegated.text
    submitted = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert submitted.status_code == 200, submitted.text

    app.dependency_overrides[get_roles] = lambda: ["admin"]
    app.dependency_overrides[decode_access_token] = lambda: {
        **JETON,
        "sub": "delegated-admin-subject",
    }
    correction = cours_client.post(
        f"/api/courses/{course_id}/demander-correction",
        json={"commentaire": "Préciser les consignes de sécurité."},
    )

    assert correction.status_code == 200, correction.text
    assert correction.json()["statut"] == "MODIFICATION_DEMANDEE"
    assert correction.json()["commentaire_correction"] == "Préciser les consignes de sécurité."

    versions = cours_client.get(f"/api/courses/{course_id}/versions")
    assert [version["numero_version"] for version in versions.json()] == [1]
    assert versions.json()[0]["snapshot"]["titre"] == "Cours à corriger"

    resubmitted = cours_client.post(f"/api/courses/{course_id}/soumettre-validation")
    assert resubmitted.status_code == 200, resubmitted.text
    assert resubmitted.json()["statut"] == "SOUMIS_N1"
    assert resubmitted.json()["numero_version"] == 2

    empty_comment = cours_client.post(
        f"/api/courses/{course_id}/demander-correction",
        json={"commentaire": "   "},
    )
    assert empty_comment.status_code == 422
    versions = cours_client.get(f"/api/courses/{course_id}/versions")
    assert [version["numero_version"] for version in versions.json()] == [1, 2]

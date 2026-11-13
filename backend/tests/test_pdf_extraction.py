import base64
from types import SimpleNamespace

import pymupdf

from app.services.courses import course_pdf_crop
from app.services.courses.course_pdf_extraction.figures import (
    _associer_legendes,
    _detecter_contours_cv,
)
from app.services.courses.course_pdf_extraction.tables import _html_contenu_page


def _pdf_tableau_borde() -> bytes:
    document = pymupdf.open()
    page = document.new_page(width=400, height=260)
    for x in (30, 140, 250, 360):
        page.draw_line((x, 50), (x, 210))
    for y in (50, 90, 130, 170, 210):
        page.draw_line((30, y), (360, y))
    for ligne, valeurs in enumerate((
        ("Produit", "Montant", "Année"),
        ("Intermédiation bancaire", "100", "2024"),
        ("Revenus nets des commissions", "35", "2024"),
        ("Résultat", "135", "2024"),
    )):
        for colonne, valeur in enumerate(valeurs):
            page.insert_text((34 + colonne * 110, 75 + ligne * 40), valeur, fontsize=9)
    contenu = document.tobytes()
    document.close()
    return contenu


def test_tableau_borde_bien_structure_est_rendu_en_html():
    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(
        _pdf_tableau_borde(), 1, 1
    )

    tableau = next(item for item in candidats if item["type"] == "tableau")
    assert tableau["contenu_html"].count("<th>") == 3
    assert "Intermédiation bancaire" in tableau["contenu_html"]
    assert "Revenus nets des commissions" in tableau["contenu_html"]
    assert tableau["origine"] == "tableau"
    assert tableau["score_structure"] >= course_pdf_crop.CONFIG.seuil_structure
    assert tableau["texte"]
    assert "image_base64" in tableau


def test_compte_en_t_reste_une_figure_avec_ses_libelles():
    document = pymupdf.open()
    page = document.new_page(width=400, height=260)
    page.draw_line((200, 55), (200, 205))
    page.draw_line((55, 100), (345, 100))
    page.insert_text((80, 85), "Actif", fontsize=12)
    page.insert_text((250, 85), "Passif", fontsize=12)
    page.insert_text((80, 135), "Banque 100", fontsize=11)
    page.insert_text((250, 135), "Capital 100", fontsize=11)
    contenu = document.tobytes()
    document.close()

    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(contenu, 1, 1)

    assert not any(item["type"] == "tableau" for item in candidats)
    figure = next(item for item in candidats if item["type"] == "figure")
    assert figure["origine"] in {"tableau_non_structure", "dessin"}
    assert "Actif" in figure["texte"]
    assert "Passif" in figure["texte"]


def test_texte_en_deux_colonnes_et_sommaire_ne_sont_pas_des_tableaux():
    document = pymupdf.open()
    page = document.new_page(width=480, height=680)
    page.insert_text((35, 90), "La banque analyse les opérations", fontsize=10)
    page.insert_text((35, 110), "et présente les différents résultats.", fontsize=10)
    page.insert_text((260, 90), "Le bilan décrit les ressources", fontsize=10)
    page.insert_text((260, 110), "et les emplois de l'établissement.", fontsize=10)
    page.insert_text((35, 240), "Chapitre 1 : La banque", fontsize=10)
    page.insert_text((420, 240), "12", fontsize=10)
    page.insert_text((35, 260), "Chapitre 2 : Le bilan", fontsize=10)
    page.insert_text((420, 260), "24", fontsize=10)
    contenu = document.tobytes()
    document.close()

    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(contenu, 1, 1)

    assert not any(item["type"] == "tableau" for item in candidats)


def test_image_et_dessin_vectoriel_incluent_le_texte_associe():
    document = pymupdf.open()
    page = document.new_page(width=500, height=300)
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 90, 60), False)
    pixmap.clear_with(220)
    page.insert_image(pymupdf.Rect(40, 50, 150, 125), stream=pixmap.tobytes("png"))
    page.draw_rect(pymupdf.Rect(240, 60, 440, 190), color=(0, 0, 0))
    page.draw_line((260, 125), (420, 125))
    page.insert_text((270, 110), "Entrée", fontsize=11)
    page.insert_text((350, 155), "Sortie", fontsize=11)
    contenu = document.tobytes()
    document.close()

    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(contenu, 1, 1)
    figures = [item for item in candidats if item["type"] == "figure"]

    image = next(item for item in figures if item["origine"] == "image")
    assert image["x"] < 0.08
    assert image["width"] > 0.22
    dessin = next(item for item in figures if item["origine"] == "dessin")
    assert "Entrée" in dessin["texte"]
    assert "Sortie" in dessin["texte"]
    assert base64.b64decode(dessin["image_base64"]).startswith(b"\x89PNG")


def test_rognage_partiel_retourne_le_tableau_entier():
    contenu = _pdf_tableau_borde()

    html = course_pdf_crop.extract_course_pdf_crop_html(
        contenu, 1, 0.28, 0.19, 0.12, 0.15
    )

    assert "<table>" in html
    assert "Intermédiation bancaire" in html
    assert "Revenus nets des commissions" in html


def test_import_page_inclut_les_figures_comme_images():
    document = pymupdf.open()
    page = document.new_page(width=500, height=300)
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 100, 70), False)
    pixmap.clear_with(220)
    page.insert_image(pymupdf.Rect(300, 80, 440, 180), stream=pixmap.tobytes("png"))
    page.insert_text((40, 60), "Texte de la page", fontsize=12)
    contenu = document.tobytes()
    document.close()

    html = course_pdf_crop.extract_course_pdf_page_html(contenu, 1)
    html_rognage_complet = course_pdf_crop.extract_course_pdf_crop_html(
        contenu, 1, 0, 0, 1, 1
    )

    assert "Texte de la page" in html
    assert '<figure><img src="data:image/png;base64,' in html
    assert 'alt="Illustration de la page 1"' in html
    assert '<figure><img src="data:image/png;base64,' in html_rognage_complet


def test_import_page_preserve_le_texte_autour_dune_figure_sans_le_dupliquer():
    document = pymupdf.open()
    page = document.new_page(width=500, height=300)
    page.draw_rect(pymupdf.Rect(110, 105, 190, 165), color=(0, 0, 0))
    page.insert_text(
        (35, 140),
        "Avant figure contenu interne puis texte final",
        fontsize=11,
    )
    contenu = document.tobytes()
    document.close()

    html = course_pdf_crop.extract_course_pdf_page_html(contenu, 1)

    assert "<figure>" in html
    assert html.index("Avant") < html.index("<figure>") < html.rindex("final")
    contenu_texte = html.split("<figure>", 1)[0] + html.rsplit("</figure>", 1)[-1]
    assert "Avant" in contenu_texte
    assert "final" in contenu_texte
    assert "interne" not in contenu_texte


def test_texte_chevauchant_un_tableau_est_decoupe_sans_supprimer_le_reste():
    document = pymupdf.open()
    page = document.new_page(width=500, height=300)
    page.insert_text(
        (35, 140),
        "Avant figure contenu interne puis texte final",
        fontsize=11,
    )
    zone = pymupdf.Rect(110, 105, 190, 165)
    tableau = SimpleNamespace(bbox=tuple(zone), rows=[], extract=lambda: [])
    blocs = page.get_text("dict", sort=True)["blocks"]

    html = _html_contenu_page(blocs, [tableau], page)
    document.close()

    assert "Avant" in html
    assert "final" in html
    assert "interne" not in html
    assert html.index("Avant") < html.rindex("final")


def test_import_page_prefere_le_tableau_a_une_image_superposee():
    document = pymupdf.open()
    page = document.new_page(width=400, height=300)
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 200, 90), False)
    pixmap.clear_with(220)
    page.insert_image(pymupdf.Rect(30, 80, 230, 170), stream=pixmap.tobytes("png"))
    for x in (30, 130, 230):
        page.draw_line((x, 80), (x, 170))
    for y in (80, 125, 170):
        page.draw_line((30, y), (230, y))
    page.insert_text((38, 110), "Nom", fontsize=10)
    page.insert_text((138, 110), "Valeur", fontsize=10)
    page.insert_text((38, 155), "Alpha", fontsize=10)
    page.insert_text((138, 155), "42", fontsize=10)
    contenu = document.tobytes()
    document.close()

    html = course_pdf_crop.extract_course_pdf_crop_html(contenu, 1, 0, 0, 1, 1)

    assert "<table>" in html
    assert "Alpha" in html
    assert "<img" not in html


def test_import_pages_supprime_entetes_repetes_et_numeros_de_page():
    document = pymupdf.open()
    for numero in (1, 2):
        page = document.new_page(width=400, height=800)
        page.insert_text((40, 30), "LumiMind - Document interne", fontsize=9)
        page.insert_text((40, 120), f"Reference year 202{numero}", fontsize=12)
        page.insert_text((195, 780), str(numero), fontsize=9)
    contenu = document.tobytes()
    document.close()

    pages = course_pdf_crop.extract_course_pdf_pages_html(contenu, 1, 2)

    for numero, page in enumerate(pages, start=1):
        assert "LumiMind - Document interne" not in page["html"]
        assert f"Reference year 202{numero}" in page["html"]
        assert f">{numero}<" not in page["html"]


def test_figures_proches_distinctes_ne_sont_pas_fusionnees():
    document = pymupdf.open()
    page = document.new_page(width=400, height=300)
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 50, 40), False)
    pixmap.clear_with(220)
    contenu_image = pixmap.tobytes("png")
    page.insert_image(pymupdf.Rect(100, 100, 150, 140), stream=contenu_image)
    page.insert_image(pymupdf.Rect(160, 100, 210, 140), stream=contenu_image)
    contenu = document.tobytes()
    document.close()

    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(contenu, 1, 1)

    figures = [candidat for candidat in candidats if candidat["origine"] == "image"]
    assert len(figures) == 2


def test_titre_numerote_et_paragraphe_gardent_une_hierarchie_semantique():
    document = pymupdf.open()
    page = document.new_page(width=400, height=240)
    page.insert_text((30, 55), "1.1 Titre", fontsize=20)
    page.insert_text((30, 90), "Un paragraphe de texte normal.", fontsize=11)
    contenu = document.tobytes()
    document.close()

    html = course_pdf_crop.extract_course_pdf_page_html(contenu, 1)

    assert "<h3>" in html
    assert "<p>" in html
    assert html.count("<h2>") == 0


def test_seuil_plus_eleve_ne_promouvoit_pas_un_candidat_en_tableau():
    score = course_pdf_crop.ScoreStructure(
        score=0.72,
        rejet=None,
        remplissage=0.9,
        mots_traversants=0.0,
        regularite=0.8,
        colonnes=0.8,
        texte_court=0.9,
    )

    bas = course_pdf_crop._decider(
        {"score": score}, course_pdf_crop.ConfigExtraction(seuil_structure=0.6)
    )
    haut = course_pdf_crop._decider(
        {"score": score}, course_pdf_crop.ConfigExtraction(seuil_structure=0.9)
    )

    assert bas == "tableau"
    assert haut == "figure"


def test_opencv_detecte_un_schema_vectoriel():
    document = pymupdf.open()
    page = document.new_page(width=600, height=500)
    page.draw_rect(pymupdf.Rect(140, 100, 320, 165))
    page.draw_rect(pymupdf.Rect(140, 260, 320, 325))
    page.draw_line((230, 165), (230, 260))

    regions = _detecter_contours_cv(page, pymupdf.Rect(page.rect))

    assert regions
    assert any(region["origine"] == "cv_region" for region in regions)
    document.close()


def test_une_legende_ne_peut_etre_attribuee_qua_une_figure():
    document = pymupdf.open()
    page = document.new_page(width=500, height=600)
    page.insert_text((100, 185), "Figure 1. Première figure", fontsize=9)
    page.insert_text((100, 385), "Figure 2. Deuxième figure", fontsize=9)
    regions = [
        {"bbox": pymupdf.Rect(100, 200, 400, 300), "legende": ""},
        {"bbox": pymupdf.Rect(100, 400, 400, 500), "legende": ""},
    ]

    associees = _associer_legendes(page, regions, pymupdf.Rect(page.rect), course_pdf_crop.CONFIG)

    assert associees[0]["legende"].startswith("Figure 1.")
    assert associees[1]["legende"].startswith("Figure 2.")
    document.close()


def test_image_repetee_sur_plusieurs_pages_est_ecartee():
    document = pymupdf.open()
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 100, 60), False)
    pixmap.clear_with(220)
    image = pixmap.tobytes("png")
    for _ in range(3):
        page = document.new_page(width=400, height=300)
        page.insert_image(pymupdf.Rect(120, 100, 220, 160), stream=image)
    contenu = document.tobytes()
    document.close()

    candidats = course_pdf_crop.detect_course_pdf_visual_candidates(contenu, 1, 3)

    assert not any(candidat["origine"] == "image" for candidat in candidats)

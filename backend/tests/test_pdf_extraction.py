import base64
from types import SimpleNamespace

import pymupdf

from app.services import course_pdf_crop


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

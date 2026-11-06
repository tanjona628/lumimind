"""API publique d'extraction HTML et de candidats visuels PDF de cours."""

from __future__ import annotations

import math
from typing import Any

import pymupdf

from .course_pdf_extraction.config import CONFIG, ConfigExtraction, ScoreStructure
from .course_pdf_extraction.figures import (
    _candidat,
    _collecter,
    _figures,
    _legende,
    _marger_rectangle_visuel_axes,
    _mots_dans_zone,
    _preparer_tableaux,
    _zone_figure_html,
)
from .course_pdf_extraction.geometry import _bounds_tableau, _marger_rectangle_visuel
from .course_pdf_extraction.tables import (
    _candidats_tableaux,
    _decider,
    _donnees_tableau,
    _frontieres_colonnes,
    _html_cellule,
    _html_contenu_page,
    _html_tableau,
    _html_tableau_detecte,
    _score_structure,
    _tableau_dans_zone,
    _tableau_textuel_coherent,
    _texte_cellule,
    _trouver_tables,
)
from .course_pdf_extraction.text_html import (
    _html_blocs_semantiques,
    _html_page_sans_tableaux,
    _taille_reference,
)


def extract_course_pdf_crop_html(
    pdf_bytes: bytes,
    page_number: int,
    x: float,
    y: float,
    width: float,
    height: float,
) -> str:
    if not all(math.isfinite(value) for value in (x, y, width, height)):
        raise ValueError("Les coordonnées du rognage sont invalides.")
    if x < 0 or y < 0 or width <= 0 or height <= 0 or x + width > 1 or y + height > 1:
        raise ValueError("La zone de rognage doit être comprise dans la page.")

    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
        raise ValueError("Le fichier transmis n’est pas un PDF valide.") from error

    try:
        if page_number < 1 or page_number > document.page_count:
            raise ValueError("La page sélectionnée ne correspond pas au PDF.")

        page = document[page_number - 1]
        bounds = page.rect
        clip = pymupdf.Rect(
            bounds.x0 + x * bounds.width,
            bounds.y0 + y * bounds.height,
            bounds.x0 + (x + width) * bounds.width,
            bounds.y0 + (y + height) * bounds.height,
        )
        if page.rotation:
            clip *= page.derotation_matrix
        collecte = _collecter(page, clip)
        blocs = collecte["blocs"]
        page_bounds = pymupdf.Rect(page.rect)
        if page.rotation:
            page_bounds *= page.derotation_matrix
        tables = [
            item
            for item in _preparer_tableaux(page, page_bounds)
            if _tableau_dans_zone(item["table"], clip)
        ]
        tables_acceptees = [item["table"] for item in tables if item["type"] == "tableau"]
        figures = []
        for item in tables:
            if item["type"] != "figure":
                continue
            rectangle = _marger_rectangle_visuel(
                item["bbox"],
                page_bounds,
                CONFIG.marge_tableau,
            )
            texte = _mots_dans_zone(page, item["bbox"])
            legende = _legende(page, item["bbox"])
            html = _zone_figure_html(
                page,
                page_number,
                rectangle,
                texte,
                legende,
                item["score"].score,
            )
            figures.append({"bbox": rectangle, "html": html})
        return _html_contenu_page(blocs, tables_acceptees, page, figures)
    finally:
        document.close()


def extract_course_pdf_page_html(pdf_bytes: bytes, page_number: int) -> str:
    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
        raise ValueError("Le fichier transmis n’est pas un PDF valide.") from error

    try:
        if page_number < 1 or page_number > document.page_count:
            raise ValueError("La page sélectionnée ne correspond pas au PDF.")
        return _html_page(document, page_number)
    finally:
        document.close()


def extract_course_pdf_pages_html(
    pdf_bytes: bytes,
    page_start: int,
    page_end: int,
) -> list[dict[str, int | str]]:
    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
        raise ValueError("Le fichier transmis n’est pas un PDF valide.") from error

    try:
        if page_start < 1 or page_end < page_start or page_end > document.page_count:
            raise ValueError("La plage sélectionnée ne correspond pas au PDF.")
        return [
            {"numero": page_number, "html": _html_page(document, page_number)}
            for page_number in range(page_start, page_end + 1)
        ]
    finally:
        document.close()


def detect_course_pdf_visual_candidates(
    pdf_bytes: bytes,
    page_start: int,
    page_end: int,
) -> list[dict[str, Any]]:
    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
        raise ValueError("Le fichier transmis n’est pas un PDF valide.") from error

    candidates: list[dict[str, Any]] = []
    try:
        if page_start < 1 or page_end < page_start or page_end > document.page_count:
            raise ValueError("La plage sélectionnée ne correspond pas au PDF.")
        for page_number in range(page_start, page_end + 1):
            page = document[page_number - 1]
            bounds = pymupdf.Rect(page.rect)
            if page.rotation:
                bounds *= page.derotation_matrix
            collecte = _collecter(page, bounds)
            tableaux = _preparer_tableaux(page, bounds)
            acceptes = [item for item in tableaux if item["type"] == "tableau"]
            rejetes = [item for item in tableaux if item["type"] == "figure"]
            for item in acceptes:
                bbox = item["bbox"]
                marge = max(CONFIG.marge_tableau, bbox.height * 0.25)
                rectangle = pymupdf.Rect(
                    bounds.x0,
                    max(bounds.y0, bbox.y0 - marge),
                    bounds.x1,
                    min(bounds.y1, bbox.y1 + marge),
                )
                legende = _legende(page, bbox)
                contenu = _html_tableau_detecte(item["table"], page, legende)
                if contenu:
                    candidates.append(_candidat(
                        page, page_number, "tableau", rectangle, len(candidates),
                        origine="tableau",
                        texte=_mots_dans_zone(page, bbox),
                        legende=legende,
                        score_structure=item["score"].score,
                        contenu_html=contenu,
                    ))
            for item in _figures(page, acceptes, rejetes, collecte):
                candidates.append(_candidat(
                    page,
                    page_number,
                    "figure",
                    item["bbox"],
                    len(candidates),
                    origine=item["origine"],
                    texte=item["texte"],
                    legende=item["legende"],
                    score_structure=item["score_structure"],
                ))
    finally:
        document.close()

    return candidates


def _html_page(document: Any, page_number: int) -> str:
    page = document[page_number - 1]
    bounds = pymupdf.Rect(page.rect)
    if page.rotation:
        bounds *= page.derotation_matrix
    collecte = _collecter(page, bounds)
    tableaux = _preparer_tableaux(page, bounds)
    acceptes = [item for item in tableaux if item["type"] == "tableau"]
    rejetes = [item for item in tableaux if item["type"] == "figure"]
    figures = []
    for item in _figures(page, acceptes, rejetes, collecte):
        image = _zone_figure_html(
            page,
            page_number,
            item["bbox"],
            item["texte"],
            item["legende"],
            item["score_structure"],
        )
        figures.append({"bbox": item["bbox"], "html": image})
    return _html_contenu_page(
        collecte["blocs"],
        [item["table"] for item in acceptes],
        page,
        figures,
    )

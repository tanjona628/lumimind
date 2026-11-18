"""API publique d'extraction HTML et de candidats visuels PDF de cours."""

from __future__ import annotations

import base64
import math
from typing import Any

import cv2
import numpy as np
import pymupdf

from .course_pdf_extraction.config import CONFIG, ConfigExtraction, ScoreStructure
from .course_pdf_extraction.figures import (
    _candidat,
    _collecter,
    _figures,
    _legende,
    _mots_dans_zone,
    _preparer_tableaux,
    _zone_figure_html,
)
from .course_pdf_extraction.geometry import (
    _bounds_tableau,
    _marger_rectangle_visuel,
)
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
    _nettoyer_blocs_de_marge,
    _taille_reference,
    _textes_repetes_de_marge,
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
        details_tableaux_acceptes = [item for item in tables if item["type"] == "tableau"]
        tables_rejetees = [item for item in tables if item["type"] == "figure"]
        figures = []
        figures_detectees = _figures(
            page,
            details_tableaux_acceptes,
            tables_rejetees,
            collecte,
            zone=clip,
        )
        for item in figures_detectees:
            html = _zone_figure_html(
                page,
                page_number,
                item["bbox"],
                item["texte"],
                item["legende"],
                item["score_structure"],
            )
            figures.append({"bbox": item["bbox"], "html": html})
        est_page_complete = x <= 0.01 and y <= 0.01 and x + width >= 0.99 and y + height >= 0.99
        if est_page_complete:
            zones_protegees = [
                _bounds_tableau(item["table"])
                for item in details_tableaux_acceptes
            ] + [item["bbox"] for item in figures_detectees]
            blocs = _nettoyer_blocs_de_marge(
                blocs,
                tuple(page_bounds),
                _textes_repetes_de_marge(list(document)),
                zones_protegees,
            )
        return _html_contenu_page(
            blocs,
            [item["table"] for item in details_tableaux_acceptes],
            page,
            figures,
        )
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
        return _extract_selected_pages_html(
            document,
            list(range(page_start, page_end + 1)),
        )
    finally:
        document.close()


def extract_course_pdf_selected_pages_html(
    pdf_bytes: bytes,
    page_numbers: list[int],
) -> list[dict[str, int | str]]:
    try:
        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
        raise ValueError("Le fichier transmis n’est pas un PDF valide.") from error

    try:
        return _extract_selected_pages_html(document, page_numbers)
    finally:
        document.close()


def _extract_selected_pages_html(
    document: Any,
    page_numbers: list[int],
) -> list[dict[str, int | str]]:
    if not page_numbers:
        raise ValueError("Sélectionnez au moins une page du PDF.")
    if any(page < 1 or page > document.page_count for page in page_numbers):
        raise ValueError("La page sélectionnée ne correspond pas au PDF.")

    textes_repetes = _textes_repetes_de_marge(list(document))
    return [
        {
            "numero": page_number,
            "html": _html_page(document, page_number, textes_repetes),
        }
        for page_number in dict.fromkeys(page_numbers)
    ]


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
                rectangle = _marger_rectangle_visuel(bbox, bounds, marge)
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

    return _filter_repeated_candidates(
        candidates,
        page_end - page_start + 1,
    )


def _perceptual_hash(candidate: dict[str, Any]) -> int | None:
    image = cv2.imdecode(
        np.frombuffer(base64.b64decode(candidate["image_base64"]), dtype=np.uint8),
        cv2.IMREAD_GRAYSCALE,
    )
    if image is None:
        return None
    resized = cv2.resize(image, (32, 32), interpolation=cv2.INTER_AREA)
    coefficients = cv2.dct(np.float32(resized))[:8, :8]
    median = float(np.median(coefficients[1:, :]))
    result = 0
    for value in coefficients.flatten():
        result = (result << 1) | int(value > median)
    return result


def _filter_repeated_candidates(
    candidates: list[dict[str, Any]],
    total_pages: int,
) -> list[dict[str, Any]]:
    if total_pages < 3:
        return candidates

    groupes: list[dict[str, Any]] = []
    hashes: list[int | None] = []
    for candidat in candidates:
        empreinte = _perceptual_hash(candidat)
        hashes.append(empreinte)
        if empreinte is None:
            continue
        groupe = next(
            (
                item
                for item in groupes
                if (item["empreinte"] ^ empreinte).bit_count()
                <= CONFIG.distance_hash_max
            ),
            None,
        )
        if groupe is None:
            groupe = {"empreinte": empreinte, "pages": set()}
            groupes.append(groupe)
        groupe["pages"].add(candidat["page"])

    seuil_pages = max(2, math.ceil(total_pages * CONFIG.repetition_pages_min))
    empreintes_repetes = {
        groupe["empreinte"]
        for groupe in groupes
        if len(groupe["pages"]) >= seuil_pages
    }
    return [
        candidat
        for candidat, empreinte in zip(candidates, hashes)
        if empreinte is None
        or not any(
            (empreinte ^ repetee).bit_count() <= CONFIG.distance_hash_max
            for repetee in empreintes_repetes
        )
    ]


def _html_page(
    document: Any,
    page_number: int,
    textes_repetes: set[tuple[str, str]] | None = None,
) -> str:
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
    zones_protegees = [
        _bounds_tableau(item["table"])
        for item in acceptes
    ] + [figure["bbox"] for figure in figures]
    blocs = _nettoyer_blocs_de_marge(
        collecte["blocs"],
        tuple(bounds),
        textes_repetes if textes_repetes is not None else _textes_repetes_de_marge(list(document)),
        zones_protegees,
    )
    return _html_contenu_page(
        blocs,
        [item["table"] for item in acceptes],
        page,
        figures,
    )

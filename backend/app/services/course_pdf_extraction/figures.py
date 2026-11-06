"""Collecte et rendu des figures et candidats visuels PDF."""

from __future__ import annotations

import base64
import re
from html import escape
from typing import Any

import pymupdf

from .config import CONFIG, ConfigExtraction
from .geometry import _marger_rectangle_visuel_axes
from .tables import _html_tableau, _preparer_tableaux

def _collecter(page: Any, zone: pymupdf.Rect) -> dict[str, Any]:
    dessins = page.get_drawings()
    return {
        "mots": page.get_text("words", clip=zone, sort=True),
        "blocs": page.get_text("dict", clip=zone, sort=True).get("blocks", []),
        "dessins": page.cluster_drawings(clip=zone, drawings=dessins),
        "images": page.get_image_info(xrefs=True),
    }


def _mots_dans_zone(page: Any, zone: pymupdf.Rect) -> str:
    return " ".join(
        str(mot[4]).strip()
        for mot in page.get_text("words", clip=zone, sort=True)
        if str(mot[4]).strip()
    )


def _mots_recouverts(
    page: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> str:
    mots = page.get_text("words", clip=zone, sort=True)
    retenus = []
    for mot in mots:
        aire = max(0.0, float(mot[2]) - float(mot[0])) * max(
            0.0, float(mot[3]) - float(mot[1])
        )
        intersection = max(0.0, min(float(mot[2]), zone.x1) - max(float(mot[0]), zone.x0))
        intersection *= max(0.0, min(float(mot[3]), zone.y1) - max(float(mot[1]), zone.y0))
        if aire and intersection / aire >= config.recouvrement_texte_figure:
            retenus.append(str(mot[4]).strip())
    return " ".join(mot for mot in retenus if mot)


def _legende(
    page: Any,
    bbox: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> str:
    motifs = re.compile(r"^(Figure|Fig\.|Tableau|Schéma)\s*\d", re.IGNORECASE)
    candidates: list[tuple[int, float, str]] = []
    for bloc in page.get_text("blocks", sort=True):
        x0, y0, x1, y1, contenu = bloc[:5]
        texte = str(contenu).strip()
        if not texte or len(texte) > config.longueur_legende_max:
            continue
        vertical = bbox.y0 - y1 if y1 <= bbox.y0 else y0 - bbox.y1
        horizontal = max(0.0, min(x1, bbox.x1) - max(x0, bbox.x0))
        if vertical < 0 or vertical > config.distance_legende:
            continue
        if horizontal < min(x1 - x0, bbox.width) * 0.5:
            continue
        candidates.append((0 if motifs.search(texte) else 1, vertical, texte))
    return min(candidates, default=(0, 0.0, ""))[2]


def _zone_figure_html(
    page: Any,
    page_number: int,
    rectangle: pymupdf.Rect,
    texte: str,
    legende: str,
    score_structure: float | None = None,
    config: ConfigExtraction = CONFIG,
) -> str:
    candidat = _candidat(
        page,
        page_number,
        "figure",
        rectangle,
        0,
        origine="tableau_non_structure",
        texte=texte,
        legende=legende,
        score_structure=score_structure,
        config=config,
    )
    image = f'data:image/png;base64,{candidat["image_base64"]}'
    alt = escape(texte or legende)
    caption = f"<figcaption>{escape(legende)}</figcaption>" if legende else ""
    transcription = f"<p>{escape(texte)}</p>" if texte else ""
    return f'<figure><img src="{image}" alt="{alt}">{caption}{transcription}</figure>'


def _figures(
    page: Any,
    tables_acceptees: list[dict[str, Any]],
    tables_rejetees: list[dict[str, Any]],
    collecte: dict[str, Any],
    config: ConfigExtraction = CONFIG,
) -> list[dict[str, Any]]:
    limites = pymupdf.Rect(page.rect)
    if page.rotation:
        limites *= page.derotation_matrix
    aire_page = limites.get_area()
    sources: list[dict[str, Any]] = []
    for item in tables_rejetees:
        sources.append({
            "bbox": item["bbox"],
            "origine": "tableau_non_structure",
            "score_structure": item["score"].score,
        })
    for image in collecte["images"]:
        bbox = pymupdf.Rect(image["bbox"])
        if not bbox.is_empty:
            sources.append({"bbox": bbox, "origine": "image", "score_structure": None})
    for dessin in collecte["dessins"]:
        bbox = pymupdf.Rect(dessin)
        if bbox.is_empty or any(
            (bbox & table["bbox"]).get_area() / max(bbox.get_area(), 1.0) >= 0.5
            for table in tables_acceptees
        ):
            continue
        sources.append({"bbox": bbox, "origine": "dessin", "score_structure": None})
    return _fusionner_figures(page, sources, limites, aire_page, config)


def _fusionner_figures(
    page: Any,
    sources: list[dict[str, Any]],
    limites: pymupdf.Rect,
    aire_page: float,
    config: ConfigExtraction,
) -> list[dict[str, Any]]:
    groupes: list[dict[str, Any]] = []
    for source in sources:
        bbox = pymupdf.Rect(source["bbox"])
        indices = [
            index
            for index, item in enumerate(groupes)
            if bbox.x0 <= item["bbox"].x1 + config.fusion_figures
            and item["bbox"].x0 <= bbox.x1 + config.fusion_figures
            and bbox.y0 <= item["bbox"].y1 + config.fusion_figures
            and item["bbox"].y0 <= bbox.y1 + config.fusion_figures
        ]
        if not indices:
            groupes.append({**source, "bbox": bbox})
        else:
            groupe = groupes[indices[0]]
            groupe["bbox"] |= bbox
            if source["origine"] == "tableau_non_structure":
                groupe["origine"] = source["origine"]
                groupe["score_structure"] = source["score_structure"]
            for index in reversed(indices[1:]):
                groupe["bbox"] |= groupes[index]["bbox"]
                if groupes[index]["origine"] == "tableau_non_structure":
                    groupe["origine"] = "tableau_non_structure"
                    groupe["score_structure"] = groupes[index]["score_structure"]
                del groupes[index]
    resultats = []
    for groupe in groupes:
        bbox = groupe["bbox"]
        if (
            bbox.width < config.largeur_min_figure
            or bbox.height < config.hauteur_min_figure
            or bbox.get_area() < aire_page * config.aire_min_figure
            or bbox.get_area() > aire_page * config.aire_max_figure
        ):
            continue
        rectangle = _marger_rectangle_visuel_axes(
            bbox,
            limites,
            marge_x=config.marge_figure_horizontale,
            marge_y=config.marge_figure,
        )
        texte = _mots_recouverts(page, rectangle, config)
        legende = _legende(page, rectangle, config)
        resultats.append({
            **groupe,
            "bbox": rectangle,
            "texte": texte,
            "legende": legende,
        })
    return resultats


def _candidat(
    page: Any,
    page_number: int,
    kind: str,
    rectangle: pymupdf.Rect,
    index: int,
    *,
    origine: str,
    texte: str,
    legende: str,
    score_structure: float | None,
    contenu_html: str | None = None,
    config: ConfigExtraction = CONFIG,
) -> dict[str, Any]:
    bounds = page.rect
    rectangle_affiche = pymupdf.Rect(rectangle)
    if page.rotation:
        rectangle_affiche *= page.rotation_matrix
    scale = min(
        config.echelle_max,
        config.taille_max_px / max(rectangle.width, rectangle.height),
    )
    pixmap = page.get_pixmap(
        matrix=pymupdf.Matrix(scale, scale),
        clip=rectangle,
        alpha=False,
    )
    candidat = {
        "id": f"{page_number}-{kind}-{index}",
        "type": kind,
        "page": page_number,
        "x": (rectangle_affiche.x0 - bounds.x0) / bounds.width,
        "y": (rectangle_affiche.y0 - bounds.y0) / bounds.height,
        "width": rectangle_affiche.width / bounds.width,
        "height": rectangle_affiche.height / bounds.height,
        "image_base64": base64.b64encode(pixmap.tobytes("png")).decode("ascii"),
        "texte": texte,
        "legende": legende,
        "origine": origine,
        "score_structure": score_structure,
    }
    if contenu_html is not None and kind == "tableau":
        candidat["contenu_html"] = contenu_html
    return candidat

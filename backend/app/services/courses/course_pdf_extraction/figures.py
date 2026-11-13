"""Collecte et rendu des figures et candidats visuels PDF."""

from __future__ import annotations

import base64
import logging
import re
from html import escape
from importlib import import_module
from typing import Any

import cv2
import numpy as np
import pymupdf

from .config import CONFIG, ConfigExtraction
from .geometry import _marger_rectangle_visuel_axes
from .tables import _html_tableau, _preparer_tableaux

LOGGER = logging.getLogger(__name__)
_layout_model: Any = None
_layout_load_attempted = False


def _detecter_layout(page: Any, limites: pymupdf.Rect) -> list[dict[str, Any]]:
    global _layout_model, _layout_load_attempted
    if not _layout_load_attempted:
        _layout_load_attempted = True
        try:
            module = import_module("pymupdf.layout.DocumentLayoutAnalyzer")
            _layout_model = module.get_model()
        except ImportError:
            LOGGER.info("PyMuPDF-Layout n'est pas installé; détection ignorée.")
        except Exception:
            LOGGER.exception("Impossible de charger le modèle PyMuPDF-Layout.")
    if _layout_model is None:
        return []

    try:
        detections = _layout_model.predict(page) or []
    except Exception:
        LOGGER.exception("La détection PyMuPDF-Layout a échoué.")
        return []

    regions = []
    for detection in detections:
        if len(detection) < 5 or str(detection[4]).lower() not in {"picture", "figure"}:
            continue
        bbox = pymupdf.Rect(detection[:4]) & limites
        if bbox.width >= 10 and bbox.height >= 10:
            regions.append({"bbox": bbox, "origine": "layout"})
    return regions


def _detecter_contours_cv(
    page: Any,
    limites: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
    dessins: list[Any] | None = None,
) -> list[dict[str, Any]]:
    zoom = min(
        config.zoom_detection,
        4096 / max(limites.width, limites.height, 1.0),
    )
    pixmap = page.get_pixmap(
        matrix=pymupdf.Matrix(zoom, zoom),
        alpha=False,
    )
    pixels = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(
        pixmap.height,
        pixmap.width,
        pixmap.n,
    )
    if pixmap.n == 1:
        gray = pixels[:, :, 0]
    elif pixmap.n == 4:
        gray = cv2.cvtColor(pixels, cv2.COLOR_RGBA2GRAY)
    else:
        gray = cv2.cvtColor(pixels, cv2.COLOR_RGB2GRAY)

    edges = cv2.Canny(gray, 60, 180)
    gap = max(1, round(config.fusion_cv_px * zoom / config.zoom_detection))
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (gap, gap))
    dilated = cv2.dilate(edges, kernel, iterations=1)
    contours, _ = cv2.findContours(
        dilated,
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_SIMPLE,
    )

    regions = []
    for contour in contours:
        if cv2.contourArea(contour) < config.aire_min_cv_px:
            continue
        x, y, width, height = cv2.boundingRect(contour)
        if (
            width / zoom < config.largeur_min_figure
            or height / zoom < config.hauteur_min_figure
        ):
            continue
        ratio = width / height if height else 1.0
        if ratio > 20 or ratio < 0.05:
            continue

        bbox = pymupdf.Rect(
            (pixmap.x + x) / zoom,
            (pixmap.y + y) / zoom,
            (pixmap.x + x + width) / zoom,
            (pixmap.y + y + height) / zoom,
        )
        if page.rotation:
            bbox *= page.derotation_matrix
        bbox &= limites
        if bbox.is_empty:
            continue

        aire_page = limites.get_area()
        marge = min(config.marge_cv, limites.height * 0.08)
        if (
            bbox.y0 < limites.y0 + marge
            or bbox.y1 > limites.y1 - marge
            or bbox.get_area() > aire_page * config.aire_max_cv
        ):
            continue
        aire_bbox = bbox.get_area()
        aire_texte = 0.0
        for bloc in page.get_text("blocks", clip=bbox):
            if len(bloc) > 6 and bloc[6] != 0:
                continue
            intersection = pymupdf.Rect(bloc[:4]) & bbox
            aire_texte += intersection.get_area()
        if aire_bbox and aire_texte / aire_bbox >= config.couverture_texte_cv_max:
            continue
        if dessins and _region_cv_contient_paragraphe_sur_dessin(
            page,
            bbox,
            dessins,
        ):
            continue
        if bbox.height < 40:
            texte = page.get_text("text", clip=bbox).strip()
            if re.search(r"\b(?:figure|fig\.?|table|tableau|chart|diagram)\s*(?:no\.?|#)?\s*\d", texte, re.I):
                continue
        regions.append({"bbox": bbox, "origine": "cv_region"})
    return regions


def _region_cv_contient_paragraphe_sur_dessin(
    page: Any,
    region: pymupdf.Rect,
    dessins: list[Any],
) -> bool:
    for dessin in dessins:
        bbox_dessin = pymupdf.Rect(dessin)
        aire_minimale = min(region.get_area(), bbox_dessin.get_area())
        if aire_minimale <= 0 or (region & bbox_dessin).get_area() / aire_minimale < 0.5:
            continue
        for bloc in page.get_text("blocks", clip=region):
            if len(bloc) > 6 and bloc[6] != 0:
                continue
            texte = str(bloc[4]).strip()
            if len(re.findall(r"\w+", texte)) < 6:
                continue
            bbox_texte = pymupdf.Rect(bloc[:4])
            aire_texte = bbox_texte.get_area()
            if aire_texte <= 0:
                continue
            aire_dans_dessin = (bbox_texte & bbox_dessin).get_area()
            if 1 - aire_dans_dessin / aire_texte >= 0.35:
                return True
    return False


def _collecter(page: Any, zone: pymupdf.Rect) -> dict[str, Any]:
    dessins = page.get_drawings()
    regions_dessins = page.cluster_drawings(clip=zone, drawings=dessins)
    return {
        "mots": page.get_text("words", clip=zone, sort=True),
        "blocs": page.get_text("dict", clip=zone, sort=True).get("blocks", []),
        "dessins": regions_dessins,
        "images": page.get_image_info(xrefs=True),
        "layout": _detecter_layout(page, zone),
        "cv_regions": _detecter_contours_cv(page, zone, dessins=regions_dessins),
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
    motifs = re.compile(
        r"^(Figure|Fig\.?|Table|Tableau|Chart|Diagram|Schéma)\s*\d",
        re.IGNORECASE,
    )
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
    alt = escape(legende or f"Illustration de la page {page_number}")
    caption = f"<figcaption>{escape(legende)}</figcaption>" if legende else ""
    return f'<figure><img src="{image}" alt="{alt}">{caption}</figure>'


def _figures(
    page: Any,
    tables_acceptees: list[dict[str, Any]],
    tables_rejetees: list[dict[str, Any]],
    collecte: dict[str, Any],
    config: ConfigExtraction = CONFIG,
    zone: pymupdf.Rect | None = None,
) -> list[dict[str, Any]]:
    limites = pymupdf.Rect(page.rect)
    if page.rotation:
        limites *= page.derotation_matrix
    zone = limites if zone is None else pymupdf.Rect(zone) & limites
    limites &= zone
    aire_page = limites.get_area()
    sources: list[dict[str, Any]] = []

    def ajouter_source(bbox: pymupdf.Rect, origine: str, score: float | None = None) -> None:
        bbox &= zone
        if bbox.is_empty:
            return
        if origine in {"image", "dessin", "cv_region", "layout"} and any(
            (bbox & table["bbox"]).get_area()
            / max(min(bbox.get_area(), table["bbox"].get_area()), 1.0)
            >= 0.5
            for table in tables_acceptees
        ):
            return
        sources.append({
            "bbox": bbox,
            "origine": origine,
            "score_structure": score,
        })

    for item in tables_rejetees:
        ajouter_source(
            pymupdf.Rect(item["bbox"]),
            "tableau_non_structure",
            item["score"].score,
        )
    for image in collecte["images"]:
        ajouter_source(pymupdf.Rect(image["bbox"]), "image")
    for dessin in collecte["dessins"]:
        bbox = pymupdf.Rect(dessin)
        ajouter_source(bbox, "dessin")
    for region in collecte.get("layout", []):
        ajouter_source(pymupdf.Rect(region["bbox"]), "layout")
    for region in collecte.get("cv_regions", []):
        ajouter_source(pymupdf.Rect(region["bbox"]), "cv_region")
    return _fusionner_figures(page, sources, limites, aire_page, config)


def _fusionner_figures(
    page: Any,
    sources: list[dict[str, Any]],
    limites: pymupdf.Rect,
    aire_page: float,
    config: ConfigExtraction,
) -> list[dict[str, Any]]:
    groupes: list[dict[str, Any]] = []
    marge_fusion = min(
        config.fusion_figures,
        max(4.0, min(limites.width, limites.height) * 0.04),
    )

    def se_chevauchent_suffisamment(
        premiere: pymupdf.Rect,
        seconde: pymupdf.Rect,
    ) -> float:
        aire_minimale = min(premiere.get_area(), seconde.get_area())
        return (
            (premiere & seconde).get_area() / aire_minimale
            if aire_minimale > 0 else 0.0
        )

    def peut_fusionner(source: dict[str, Any], groupe: dict[str, Any], bbox: pymupdf.Rect) -> bool:
        origines = groupe["_origines"] | {source["origine"]}
        taux_recouvrement = se_chevauchent_suffisamment(bbox, groupe["bbox"])
        if "cv_region" in origines or "layout" in origines:
            return taux_recouvrement >= 0.3
        if "image" in origines:
            if source["origine"] == "image" and "image" in groupe["_origines"]:
                return taux_recouvrement >= 0.5
            if source["origine"] == "dessin" or "dessin" in groupe["_origines"]:
                return taux_recouvrement >= 0.35
            return taux_recouvrement >= 0.2
        return (
            bbox.x0 <= groupe["bbox"].x1 + marge_fusion
            and groupe["bbox"].x0 <= bbox.x1 + marge_fusion
            and bbox.y0 <= groupe["bbox"].y1 + marge_fusion
            and groupe["bbox"].y0 <= bbox.y1 + marge_fusion
        )

    for source in sources:
        bbox = pymupdf.Rect(source["bbox"])
        indices = [
            index
            for index, item in enumerate(groupes)
            if peut_fusionner(source, item, bbox)
        ]
        if not indices:
            groupes.append({**source, "bbox": bbox, "_origines": {source["origine"]}})
        else:
            groupe = groupes[indices[0]]
            groupe["bbox"] |= bbox
            groupe["_origines"].add(source["origine"])
            if source["origine"] == "tableau_non_structure":
                groupe["origine"] = source["origine"]
                groupe["score_structure"] = source["score_structure"]
            for index in reversed(indices[1:]):
                groupe["bbox"] |= groupes[index]["bbox"]
                groupe["_origines"].update(groupes[index]["_origines"])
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
            **{cle: valeur for cle, valeur in groupe.items() if not cle.startswith("_")},
            "bbox": rectangle,
            "texte": texte,
            "legende": legende,
        })
    return _associer_legendes(page, resultats, limites, config)


def _associer_legendes(
    page: Any,
    regions: list[dict[str, Any]],
    limites: pymupdf.Rect,
    config: ConfigExtraction,
) -> list[dict[str, Any]]:
    motif = re.compile(
        r"\b(Figure|Fig\.?|Plate|Table|Tableau|Map|Chart|Diagram|Schéma|Exhibit)"
        r"\s*(?:No\.?|Number|#)?\s*\.?\s*(\d+[\.-]?\d*)",
        re.IGNORECASE,
    )
    legendes = []
    for bloc in page.get_text("dict").get("blocks", []):
        if bloc.get("type") != 0:
            continue
        lignes = bloc.get("lines", [])
        texte = " ".join(
            "".join(span.get("text", "") for span in ligne.get("spans", []))
            for ligne in lignes
        ).strip()
        correspondance = motif.search(texte)
        if not correspondance:
            continue
        legendes.append({
            "bbox": pymupdf.Rect(bloc["bbox"]),
            "texte": texte[:300],
            "numero": correspondance,
        })

    paires = []
    for index_region, region in enumerate(regions):
        bbox = pymupdf.Rect(region["bbox"])
        for index_legende, legende in enumerate(legendes):
            match = legende["numero"]
            est_table = match.group(1).lower().startswith(("table",))
            if est_table:
                continue
            caption = legende["bbox"]
            if caption.y1 <= bbox.y0:
                distance = bbox.y0 - caption.y1
                position = "above"
                if distance > config.distance_legende_au_dessus:
                    continue
            elif caption.y0 >= bbox.y1:
                distance = caption.y0 - bbox.y1
                position = "below"
                if distance > config.distance_legende_en_dessous:
                    continue
            else:
                continue

            centre_figure = (bbox.x0 + bbox.x1) / 2
            centre_legende = (caption.x0 + caption.x1) / 2
            largeur_figure = max(1.0, bbox.width)
            alignement = abs(centre_figure - centre_legende)
            rapport_largeur = caption.width / largeur_figure
            score = 4.0 - distance / 100
            score += 1.0 if alignement < 40 else -0.5
            score += 0.5 if 0.4 <= rapport_largeur <= 1.4 else 0
            score += 0.5 if position == "above" else -1.0
            if score >= 3.5:
                paires.append((score, index_region, index_legende))

    paires.sort(reverse=True)
    regions_attribuees: set[int] = set()
    legendes_attribuees: set[int] = set()
    for _, index_region, index_legende in paires:
        if index_region in regions_attribuees or index_legende in legendes_attribuees:
            continue
        region = regions[index_region]
        legende = legendes[index_legende]
        bbox = pymupdf.Rect(region["bbox"])
        caption = legende["bbox"]
        marge = config.marge_finale
        if caption.y1 <= bbox.y0:
            marge_autorisee = min(
                caption.height + bbox.y0 - caption.y1 + marge,
                80.0,
            )
            y0 = max(caption.y0 - marge, bbox.y0 - marge_autorisee)
            y1 = bbox.y1 + marge
        else:
            marge_autorisee = min(
                caption.height + caption.y0 - bbox.y1 + marge,
                80.0,
            )
            y0 = bbox.y0 - marge
            y1 = min(caption.y1 + marge, bbox.y1 + marge_autorisee)
        region["bbox"] = pymupdf.Rect(
            max(limites.x0, min(bbox.x0, caption.x0) - marge),
            max(limites.y0, y0),
            min(limites.x1, max(bbox.x1, caption.x1) + marge),
            min(limites.y1, y1),
        )
        region["legende"] = legende["texte"]
        regions_attribuees.add(index_region)
        legendes_attribuees.add(index_legende)
    return regions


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

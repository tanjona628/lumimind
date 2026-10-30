"""Extraction HTML d'une zone de PDF de cours."""

from __future__ import annotations

import math
import re
from html import escape, unescape
from statistics import median
from typing import Any

import pymupdf

_MARQUEUR_LISTE = re.compile(r"^\s*(?:[•●▪◦‣⁃·]|\d+[.)]|[–—-])\s+")


def _taille_reference(blocs: list[dict[str, Any]]) -> float:
    tailles = [
        float(span.get("size", 0))
        for bloc in blocs
        for ligne in bloc.get("lines", [])
        for span in ligne.get("spans", [])
        if span.get("text", "").strip()
    ]
    return median(tailles) if tailles else 0


def _html_ligne(ligne: dict[str, Any]) -> str:
    morceaux: list[str] = []
    for span in _spans_uniques(ligne):
        texte = escape(span.get("text", ""))
        flags = int(span.get("flags", 0))
        if flags & 2:
            texte = f"<em>{texte}</em>"
        if flags & 16:
            texte = f"<strong>{texte}</strong>"
        morceaux.append(texte)
    return "".join(morceaux).strip()


def _html_ligne_sans_prefixe(ligne: dict[str, Any], longueur: int) -> str:
    morceaux: list[str] = []
    restant = longueur
    for span in _spans_uniques(ligne):
        texte_brut = span.get("text", "")
        if restant:
            retire = min(restant, len(texte_brut))
            texte_brut = texte_brut[retire:]
            restant -= retire
        texte = escape(texte_brut)
        if texte:
            flags = int(span.get("flags", 0))
            if flags & 2:
                texte = f"<em>{texte}</em>"
            if flags & 16:
                texte = f"<strong>{texte}</strong>"
            morceaux.append(texte)
    return "".join(morceaux).strip()


def _spans_uniques(ligne: dict[str, Any]) -> list[dict[str, Any]]:
    spans: list[dict[str, Any]] = []
    for span in ligne.get("spans", []):
        texte = re.sub(r"\s+", " ", span.get("text", "")).strip()
        if texte and any(
            re.sub(r"\s+", " ", precedent.get("text", "")).strip().casefold() == texte.casefold()
            and _zones_texte_superposees(precedent.get("bbox"), span.get("bbox"))
            for precedent in spans
        ):
            continue
        spans.append(span)
    return spans


def _zones_texte_superposees(premiere: Any, seconde: Any) -> bool:
    if not premiere or not seconde or len(premiere) != 4 or len(seconde) != 4:
        return False
    intersection_largeur = max(0.0, min(premiere[2], seconde[2]) - max(premiere[0], seconde[0]))
    intersection_hauteur = max(0.0, min(premiere[3], seconde[3]) - max(premiere[1], seconde[1]))
    intersection = intersection_largeur * intersection_hauteur
    aire_premiere = max(0.0, premiere[2] - premiere[0]) * max(0.0, premiere[3] - premiere[1])
    aire_seconde = max(0.0, seconde[2] - seconde[0]) * max(0.0, seconde[3] - seconde[1])
    aire_minimale = min(aire_premiere, aire_seconde)
    return aire_minimale > 0 and intersection / aire_minimale >= 0.8


def _html_blocs_semantiques(
    blocs: list[dict[str, Any]],
    taille_reference: float | None = None,
) -> str:
    blocs_texte = [bloc for bloc in blocs if bloc.get("type") == 0]
    if taille_reference is None:
        taille_reference = _taille_reference(blocs_texte)
    resultats: list[str] = []

    for bloc in blocs_texte:
        lignes_html: list[str] = []
        tailles_bloc: list[float] = []
        for ligne in bloc.get("lines", []):
            for span in ligne.get("spans", []):
                if span.get("text", "").strip():
                    tailles_bloc.append(float(span.get("size", 0)))
            ligne_html = _html_ligne(ligne)
            if ligne_html:
                lignes_html.append(ligne_html)

        contenu = " ".join(lignes_html)
        if not contenu:
            continue
        tag = "h2" if taille_reference and max(tailles_bloc, default=0) >= taille_reference * 1.15 else "p"
        resultats.append(f"<{tag}>{contenu}</{tag}>")

    return "\n".join(resultats)


def _html_page_sans_tableaux(blocs: list[dict[str, Any]]) -> str:
    blocs_texte = [bloc for bloc in blocs if bloc.get("type") == 0]
    taille_reference = _taille_reference(blocs_texte)
    resultats: list[str] = []
    elements_liste: list[str] = []
    textes_deja_extraits: set[str] = set()
    elements_liste_deja_extraits: set[str] = set()
    lignes_deja_vues: list[tuple[str, Any]] = []

    def cle_texte(html: str) -> str:
        texte = re.sub(r"<[^>]+>", " ", html)
        return re.sub(r"\s+", " ", unescape(texte)).strip().casefold()

    def ajouter_paragraphe(html: str) -> None:
        cle = cle_texte(html)
        if cle and cle not in textes_deja_extraits:
            resultats.append(html)
            textes_deja_extraits.add(cle)

    def ajouter_liste() -> None:
        if elements_liste:
            items = "".join(f"<li>{item}</li>" for item in elements_liste)
            ajouter_paragraphe(f"<ul>{items}</ul>")
            elements_liste.clear()

    for bloc in blocs_texte:
        paragraphes: list[str] = []

        def vider_paragraphe() -> None:
            if paragraphes:
                contenu = " ".join(paragraphes)
                tailles = [
                    float(span.get("size", 0))
                    for ligne in bloc.get("lines", [])
                    for span in ligne.get("spans", [])
                    if span.get("text", "").strip()
                ]
                tag = "h2" if taille_reference and max(tailles, default=0) >= taille_reference * 1.15 else "p"
                ajouter_paragraphe(f"<{tag}>{contenu}</{tag}>")
                paragraphes.clear()

        for ligne in bloc.get("lines", []):
            contenu = _html_ligne(ligne)
            if not contenu:
                continue
            texte = "".join(span.get("text", "") for span in _spans_uniques(ligne))
            cle_ligne = re.sub(r"\s+", " ", texte).strip().casefold()
            bbox = ligne.get("bbox")
            if cle_ligne and any(
                texte_precedent == cle_ligne
                and _zones_texte_superposees(bbox_precedent, bbox)
                for texte_precedent, bbox_precedent in lignes_deja_vues
            ):
                continue
            if cle_ligne:
                lignes_deja_vues.append((cle_ligne, bbox))
            marqueur = _MARQUEUR_LISTE.match(texte)
            if marqueur:
                vider_paragraphe()
                item = _html_ligne_sans_prefixe(ligne, marqueur.end())
                cle_item = cle_texte(item)
                if item and cle_item not in textes_deja_extraits and cle_item not in elements_liste_deja_extraits:
                    elements_liste.append(item)
                    elements_liste_deja_extraits.add(cle_item)
            else:
                ajouter_liste()
                paragraphes.append(contenu)

        vider_paragraphe()

    ajouter_liste()
    return "\n".join(resultats)


def _trouver_tables(page: Any, clip: pymupdf.Rect, **options: Any) -> list[Any]:
    try:
        finder = page.find_tables(clip=clip, use_layout=False, **options)
    except TypeError as error:
        if "use_layout" not in str(error):
            raise
        finder = page.find_tables(clip=clip, **options)
    return list(finder.tables)


def _html_tableau(table: Any) -> str:
    lignes = [
        ligne
        for ligne in table.extract()
        if any((cellule or "").strip() for cellule in ligne)
    ]
    if not lignes:
        return ""

    entete = getattr(table, "header", None)
    premiere_ligne_est_entete = bool(
        entete
        and not getattr(entete, "external", True)
        and getattr(entete, "names", None)
    )
    lignes_html: list[str] = []
    for index, ligne in enumerate(lignes):
        balise = "th" if premiere_ligne_est_entete and index == 0 else "td"
        cellules = "".join(
            f"<{balise}>{escape(str(cellule or '')).replace(chr(10), '<br>')}</{balise}>"
            for cellule in ligne
        )
        lignes_html.append(f"<tr>{cellules}</tr>")

    if premiere_ligne_est_entete:
        entete_html = lignes_html.pop(0)
        corps_html = f"<tbody>{''.join(lignes_html)}</tbody>" if lignes_html else ""
        return f"<table><thead>{entete_html}</thead>{corps_html}</table>"
    return f"<table><tbody>{''.join(lignes_html)}</tbody></table>"


def _bloc_dans_table(bloc: dict[str, Any], bbox: tuple[float, ...]) -> bool:
    bloc_bbox = bloc.get("bbox")
    if not bloc_bbox:
        return False
    centre_x = (bloc_bbox[0] + bloc_bbox[2]) / 2
    centre_y = (bloc_bbox[1] + bloc_bbox[3]) / 2
    return bbox[0] <= centre_x <= bbox[2] and bbox[1] <= centre_y <= bbox[3]


def _html_contenu_page(blocs: list[dict[str, Any]], tables: list[Any]) -> str:
    elements: list[tuple[float, float, str]] = []
    blocs_texte = [
        bloc
        for bloc in blocs
        if bloc.get("type") == 0
        and not any(_bloc_dans_table(bloc, table.bbox) for table in tables)
    ]
    taille_reference = _taille_reference(blocs_texte)
    for bloc in blocs_texte:
        html = _html_blocs_semantiques([bloc], taille_reference)
        if html:
            bbox = bloc.get("bbox", (0, 0, 0, 0))
            elements.append((bbox[1], bbox[0], html))

    for table in tables:
        html = _html_tableau(table)
        if html:
            elements.append((table.bbox[1], table.bbox[0], html))

    elements.sort(key=lambda element: (element[0], element[1]))
    return "\n".join(html for _, _, html in elements)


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
        blocs = page.get_text("dict", clip=clip, sort=True).get("blocks", [])
        tables = _trouver_tables(page, clip)
        if not tables:
            tables = _trouver_tables(
                page,
                clip,
                strategy="text",
                min_words_vertical=2,
            )
        return _html_contenu_page(blocs, tables)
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


def _html_page(document: Any, page_number: int) -> str:
    page = document[page_number - 1]
    blocs = page.get_text("dict", sort=True).get("blocks", [])
    return _html_page_sans_tableaux(blocs)
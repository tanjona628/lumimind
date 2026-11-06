"""Extraction et mise en forme s?mantique du texte PDF."""

from __future__ import annotations

import re
from collections import Counter
from html import escape, unescape
from statistics import median
from typing import Any

from .config import CONFIG, ConfigExtraction

_MARQUEUR_LISTE = re.compile(r"^\s*(?:[•●▪◦‣⁃·]|\d+[.)]|[–—-])\s+")

_TITRE_NUMEROTE = re.compile(r"^\s*(\d+(?:\.\d+){1,3})\.?\s+\S")

_DEBUT_CODE = re.compile(
    r"^(?:>>>|\.\.\.|Traceback \(most recent call last\):|File\s+[\"'].*[\"'],\s+line\s+\d+|[\w.]+(?:Error|Exception):)"
)

_POLICES_CODE = ("mono", "courier", "consolas", "code", "source code")

_POLICES_ICONE = ("icon", "symbol", "awesome", "wingding", "webding", "dingbat")

def _taille_reference(blocs: list[dict[str, Any]]) -> float:
    tailles: Counter[float] = Counter()
    for bloc in blocs:
        for ligne in bloc.get("lines", []):
            for span in ligne.get("spans", []):
                texte = span.get("text", "").strip()
                if texte and not _est_glyphe_icone(span):
                    tailles[round(float(span.get("size", 0)), 1)] += len(texte)
    return max(tailles, key=tailles.get) if tailles else 0


def _est_glyphe_icone(span: dict[str, Any]) -> bool:
    texte = span.get("text", "").strip()
    if len(texte) != 1:
        return False
    police = str(span.get("font", "")).casefold()
    code_point = ord(texte)
    return (
        any(nom in police for nom in _POLICES_ICONE)
        or 0xE000 <= code_point <= 0xF8FF
        or 0xF0000 <= code_point <= 0xFFFFD
        or 0x100000 <= code_point <= 0x10FFFD
    )


def _texte_bloc(bloc: dict[str, Any]) -> str:
    return " ".join(
        "".join(
            span.get("text", "")
            for span in _spans_uniques(ligne)
            if not _est_glyphe_icone(span)
        ).strip()
        for ligne in bloc.get("lines", [])
    ).strip()


def _tailles_bloc(bloc: dict[str, Any]) -> list[float]:
    return [
        float(span.get("size", 0))
        for ligne in bloc.get("lines", [])
        for span in ligne.get("spans", [])
        if span.get("text", "").strip() and not _est_glyphe_icone(span)
    ]


def _niveau_titre(
    texte: str,
    tailles: list[float],
    taille_reference: float,
    nombre_lignes: int = 1,
    config: ConfigExtraction = CONFIG,
) -> int | None:
    if nombre_lignes > 3:
        return None
    titre_numerote = _TITRE_NUMEROTE.match(texte)
    if titre_numerote:
        return min(len(titre_numerote.group(1).split(".")) + 1, 4)

    taille = max(tailles, default=0)
    return 2 if taille_reference and taille >= taille_reference * config.ratio_titre else None


def _est_bloc_code(bloc: dict[str, Any]) -> bool:
    texte = _texte_bloc(bloc)
    if _DEBUT_CODE.match(texte):
        return True
    polices = [
        str(span.get("font", "")).casefold()
        for ligne in bloc.get("lines", [])
        for span in ligne.get("spans", [])
        if span.get("text", "").strip()
    ]
    return bool(polices) and all(any(nom in police for nom in _POLICES_CODE) for police in polices)


def _html_bloc_code(bloc: dict[str, Any]) -> str:
    lignes = [
        "".join(
            span.get("text", "")
            for span in _spans_uniques(ligne)
            if not _est_glyphe_icone(span)
        ).rstrip()
        for ligne in bloc.get("lines", [])
    ]
    code = "\n".join(ligne for ligne in lignes if ligne).strip("\n")
    return f"<pre><code>{escape(code)}</code></pre>" if code else ""


def _fusionner_lignes_de_paragraphe(
    blocs: list[dict[str, Any]],
    taille_reference: float,
) -> list[dict[str, Any]]:
    resultat: list[dict[str, Any]] = []

    for bloc in blocs:
        if bloc.get("type") != 0 or not bloc.get("bbox"):
            resultat.append(bloc)
            continue
        courant = {**bloc, "lines": list(bloc.get("lines", []))}
        if not resultat:
            resultat.append(courant)
            continue

        precedent = resultat[-1]
        if precedent.get("type") != 0 or not precedent.get("bbox"):
            resultat.append(courant)
            continue

        precedent_code = _est_bloc_code(precedent)
        courant_code = _est_bloc_code(courant)
        precedent_texte = _texte_bloc(precedent)
        courant_texte = _texte_bloc(courant)
        precedent_tailles = _tailles_bloc(precedent)
        courant_tailles = _tailles_bloc(courant)
        tailles = precedent_tailles + courant_tailles
        taille = median(tailles) if tailles else taille_reference
        bbox_precedent = precedent["bbox"]
        bbox_courant = courant["bbox"]
        ecart_vertical = bbox_courant[1] - bbox_precedent[3]
        ecart_horizontal = abs(bbox_courant[0] - bbox_precedent[0])
        meme_style = not tailles or max(tailles) - min(tailles) <= max(1.0, taille * 0.12)
        fin_phrase = re.search(r"[.!?:;…»\u201d)\]]$", precedent_texte)
        titre = bool(
            _niveau_titre(
                precedent_texte,
                precedent_tailles,
                taille_reference,
                len(precedent.get("lines", [])),
            )
            or _niveau_titre(
                courant_texte,
                courant_tailles,
                taille_reference,
                len(courant.get("lines", [])),
            )
        )
        liste = bool(_MARQUEUR_LISTE.match(precedent_texte) or _MARQUEUR_LISTE.match(courant_texte))
        proche = (
            ecart_vertical >= -1
            and ecart_vertical <= max(2.0, taille * (1.8 if precedent_code else 0.65))
            and ecart_horizontal <= max(4.0, taille * 0.75)
        )

        peut_fusionner = (
            precedent_code == courant_code
            and proche
            and meme_style
            and (precedent_code or (not titre and not liste and not fin_phrase))
        )
        if peut_fusionner:
            precedent["lines"].extend(courant["lines"])
            precedent["bbox"] = (
                min(bbox_precedent[0], bbox_courant[0]),
                min(bbox_precedent[1], bbox_courant[1]),
                max(bbox_precedent[2], bbox_courant[2]),
                max(bbox_precedent[3], bbox_courant[3]),
            )
        else:
            resultat.append(courant)

    return resultat


def _html_ligne(ligne: dict[str, Any]) -> str:
    morceaux: list[str] = []
    for span in _spans_uniques(ligne):
        if _est_glyphe_icone(span):
            continue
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
        if _est_glyphe_icone(span):
            continue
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
        if _est_bloc_code(bloc):
            code_html = _html_bloc_code(bloc)
            if code_html:
                resultats.append(code_html)
            continue
        lignes_html: list[str] = []
        tailles_bloc = _tailles_bloc(bloc)
        for ligne in bloc.get("lines", []):
            ligne_html = _html_ligne(ligne)
            if ligne_html:
                lignes_html.append(ligne_html)

        contenu = " ".join(lignes_html)
        if not contenu:
            continue
        niveau = _niveau_titre(
            _texte_bloc(bloc),
            tailles_bloc,
            taille_reference,
            len(bloc.get("lines", [])),
        )
        tag = f"h{niveau}" if niveau else "p"
        resultats.append(f"<{tag}>{contenu}</{tag}>")

    return "\n".join(resultats)


def _html_page_sans_tableaux(blocs: list[dict[str, Any]]) -> str:
    blocs_texte = [bloc for bloc in blocs if bloc.get("type") == 0]
    taille_reference = _taille_reference(blocs_texte)
    blocs_texte = _fusionner_lignes_de_paragraphe(blocs_texte, taille_reference)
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
            elements_html = "".join(f"<li>{element_liste}</li>" for element_liste in elements_liste)
            ajouter_paragraphe(f"<ul>{elements_html}</ul>")
            elements_liste.clear()

    for bloc in blocs_texte:
        if _est_bloc_code(bloc):
            ajouter_liste()
            code_html = _html_bloc_code(bloc)
            if code_html:
                ajouter_paragraphe(code_html)
            continue
        paragraphes: list[str] = []

        def vider_paragraphe() -> None:
            if paragraphes:
                contenu = " ".join(paragraphes)
                tailles = _tailles_bloc(bloc)
                niveau = _niveau_titre(
                    _texte_bloc(bloc),
                    tailles,
                    taille_reference,
                    len(bloc.get("lines", [])),
                )
                tag = f"h{niveau}" if niveau else "p"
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
                element_liste = _html_ligne_sans_prefixe(ligne, marqueur.end())
                cle_element_liste = cle_texte(element_liste)
                if (
                    element_liste
                    and cle_element_liste not in textes_deja_extraits
                    and cle_element_liste not in elements_liste_deja_extraits
                ):
                    elements_liste.append(element_liste)
                    elements_liste_deja_extraits.add(cle_element_liste)
            else:
                ajouter_liste()
                paragraphes.append(contenu)

        vider_paragraphe()

    ajouter_liste()
    return "\n".join(resultats)

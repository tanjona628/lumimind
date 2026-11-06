"""D?tection, ?valuation et rendu HTML des tableaux PDF."""

from __future__ import annotations

from html import escape
from typing import Any

import pymupdf

from .config import CONFIG, ConfigExtraction, ScoreStructure
from .geometry import _bounds_tableau
from .text_html import _html_blocs_semantiques, _html_page_sans_tableaux, _taille_reference

def _trouver_tables(page: Any, clip: pymupdf.Rect, **options: Any) -> list[Any]:
    try:
        finder = page.find_tables(clip=clip, use_layout=False, **options)
    except TypeError as error:
        if "use_layout" not in str(error):
            raise
        finder = page.find_tables(clip=clip, **options)
    return list(finder.tables)


def _frontieres_colonnes(table: Any, config: ConfigExtraction) -> list[float]:
    frontieres: set[float] = set()
    for ligne in getattr(table, "rows", []):
        cellules = ligne.cells
        for index in range(len(cellules) - 1):
            gauche = cellules[index]
            droite = cellules[index + 1]
            if gauche is None or droite is None:
                continue
            fin_gauche = float(gauche[2])
            debut_droite = float(droite[0])
            if abs(fin_gauche - debut_droite) <= config.tolerance_trait:
                frontieres.add((fin_gauche + debut_droite) / 2)
    return sorted(frontieres)


def _texte_cellule(page: Any, cellule: Any, secours: Any = "") -> str:
    if cellule is None:
        return str(secours or "").strip()
    mots = page.get_text("words", clip=pymupdf.Rect(cellule), sort=True)
    texte = " ".join(str(mot[4]) for mot in mots).strip()
    return texte or str(secours or "").strip()


def _donnees_tableau(page: Any, table: Any) -> list[list[str]]:
    extraction = table.extract() if callable(getattr(table, "extract", None)) else []
    lignes: list[list[str]] = []
    for index, ligne in enumerate(getattr(table, "rows", [])):
        secours = extraction[index] if index < len(extraction) else []
        lignes.append([
            _texte_cellule(page, cellule, secours[colonne] if colonne < len(secours) else "")
            for colonne, cellule in enumerate(ligne.cells)
        ])
    return lignes


def _score_structure(
    table: Any,
    page: Any,
    config: ConfigExtraction = CONFIG,
) -> ScoreStructure:
    donnees = _donnees_tableau(page, table)
    nombre_lignes = len(donnees)
    nombre_colonnes = max((len(ligne) for ligne in donnees), default=0)
    cellules = [cellule for ligne in donnees for cellule in ligne]
    remplies = [cellule for cellule in cellules if cellule.strip()]
    taux_remplissage = len(remplies) / len(cellules) if cellules else 0.0
    moyennes_lignes = [
        sum(bool(cellule.strip()) for cellule in ligne)
        for ligne in donnees
    ]
    regularite = (
        max(0.0, 1.0 - (max(moyennes_lignes) - min(moyennes_lignes)) / nombre_colonnes)
        if moyennes_lignes and nombre_colonnes else 0.0
    )
    taux_colonnes = [
        sum(bool(ligne[colonne].strip()) for ligne in donnees if colonne < len(ligne))
        / max(nombre_lignes, 1)
        for colonne in range(nombre_colonnes)
    ]
    colonnes = min(taux_colonnes, default=0.0)
    longueur_moyenne = sum(map(len, remplies)) / len(remplies) if remplies else 0.0
    texte_court = max(
        0.0,
        1.0 - longueur_moyenne / config.longueur_cellule_moyenne_max,
    )
    mots = page.get_text("words", clip=pymupdf.Rect(table.bbox), sort=True)
    frontieres = _frontieres_colonnes(table, config)
    traversants = sum(
        1
        for mot in mots
        if any(float(mot[0]) < frontiere < float(mot[2]) for frontiere in frontieres)
    )
    taux_traversants = traversants / len(mots) if mots else 0.0
    score = sum((
        config.poids_remplissage * taux_remplissage,
        config.poids_mots_traversants * (1.0 - taux_traversants),
        config.poids_regularite * regularite,
        config.poids_colonnes * colonnes,
        config.poids_texte_court * texte_court,
    ))
    motif = None
    if nombre_lignes < config.min_lignes:
        motif = "pas assez de lignes"
    elif nombre_colonnes < config.min_colonnes:
        motif = "pas assez de colonnes"
    elif len(remplies) < config.min_cellules_remplies:
        motif = "pas assez de cellules remplies"
    elif taux_remplissage < config.taux_remplissage_min:
        motif = "remplissage insuffisant"
    elif taux_traversants > config.mots_traversants_max:
        motif = "mots traversant une frontière de colonne"
    elif longueur_moyenne > config.longueur_cellule_moyenne_max:
        motif = "texte moyen des cellules trop long"
    elif colonnes < config.taux_colonne_min:
        motif = "colonne trop peu remplie"
    return ScoreStructure(
        score=score,
        rejet=motif,
        remplissage=taux_remplissage,
        mots_traversants=taux_traversants,
        regularite=regularite,
        colonnes=colonnes,
        texte_court=texte_court,
    )


def _decider(candidat: Any, config: ConfigExtraction = CONFIG) -> str:
    return (
        "tableau"
        if candidat["score"].rejet is None
        and candidat["score"].score >= config.seuil_structure
        else "figure"
    )


def _tableau_textuel_coherent(
    page: Any,
    table: Any,
    config: ConfigExtraction = CONFIG,
) -> bool:
    mots = page.get_text("words", clip=pymupdf.Rect(table.bbox), sort=True)
    frontieres = _frontieres_colonnes(table, config)
    return not any(
        float(mot[0]) < frontiere < float(mot[2])
        for mot in mots
        for frontiere in frontieres
    )


def _tableau_dans_zone(
    table: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> bool:
    bounds = _bounds_tableau(table)
    aire_tableau = bounds.width * bounds.height
    aire_zone = zone.width * zone.height
    if aire_tableau <= 0 or aire_zone <= 0:
        return False
    largeur = max(0.0, min(bounds.x1, zone.x1) - max(bounds.x0, zone.x0))
    hauteur = max(0.0, min(bounds.y1, zone.y1) - max(bounds.y0, zone.y0))
    intersection = largeur * hauteur
    return (
        intersection >= config.recouvrement_table_rognage * aire_tableau
        or intersection >= config.recouvrement_zone_sur_table * aire_zone
    )


def _candidats_tableaux(
    page: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> list[Any]:
    tables = _trouver_tables(page, zone)
    tables.extend(_trouver_tables(page, zone, strategy="text", min_words_vertical=2))
    resultat: list[Any] = []
    rectangles: set[tuple[int, int, int, int]] = set()
    for table in tables:
        bbox = pymupdf.Rect(table.bbox)
        cle = tuple(round(valeur / config.tolerance_trait) for valeur in bbox)
        if cle not in rectangles:
            rectangles.add(cle)
            resultat.append(table)
    return resultat


def _preparer_tableaux(
    page: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> list[dict[str, Any]]:
    candidats = []
    for table in _candidats_tableaux(page, zone, config):
        score = _score_structure(table, page, config)
        candidats.append({
            "table": table,
            "score": score,
            "type": _decider({"score": score}, config),
            "bbox": _bounds_tableau(table),
        })
    return candidats


def _html_cellule(page: Any, rectangle: Any, texte_secours: str) -> str:
    if rectangle is None:
        return escape(texte_secours).replace("\n", "<br>")

    contenu = page.get_text(
        "rawdict",
        clip=pymupdf.Rect(rectangle),
        sort=True,
    )
    lignes_html: list[str] = []
    for bloc in contenu.get("blocks", []):
        if bloc.get("type") != 0:
            continue
        for ligne in bloc.get("lines", []):
            morceaux: list[str] = []
            derniere_fin: float | None = None
            dernier_caractere = ""
            direction = ligne.get("dir", (1.0, 0.0))
            horizontale = abs(direction[1]) < 0.01

            for span in ligne.get("spans", []):
                texte_span: list[str] = []
                caracteres = span.get("chars", [])
                seuil_espace = max(0.75, float(span.get("size", 0)) * 0.14)
                for caractere in caracteres:
                    texte = caractere.get("c", "")
                    boite = caractere.get("bbox")
                    debut = float(boite[0]) if boite and len(boite) == 4 else None
                    fin = float(boite[2]) if boite and len(boite) == 4 else None
                    if (
                        horizontale
                        and debut is not None
                        and derniere_fin is not None
                        and dernier_caractere
                        and not dernier_caractere.isspace()
                        and texte
                        and not texte.isspace()
                        and debut - derniere_fin > seuil_espace
                    ):
                        texte_span.append(" ")
                    texte_span.append(texte)
                    if fin is not None:
                        derniere_fin = fin
                    dernier_caractere = texte

                morceaux.append(escape("".join(texte_span)))

            ligne_html = "".join(morceaux).strip()
            if ligne_html:
                lignes_html.append(ligne_html)

    contenu_html = "<br>".join(lignes_html)
    if contenu_html:
        return contenu_html
    return escape(texte_secours).replace("\n", "<br>")


def _html_tableau(table: Any, page: Any) -> str:
    donnees = _donnees_tableau(page, table)
    if not any(any(cellule.strip() for cellule in ligne) for ligne in donnees):
        return ""

    entete = getattr(table, "header", None)
    premiere_ligne_est_entete = bool(
        entete
        and not getattr(entete, "external", True)
        and getattr(entete, "names", None)
    )
    nombre_colonnes = max((len(ligne) for ligne in donnees), default=0)
    colonnes = [
        colonne
        for colonne in range(nombre_colonnes)
        if any(colonne < len(ligne) and ligne[colonne].strip() for ligne in donnees)
    ]
    lignes_html: list[str] = []
    for index, ligne in enumerate(donnees):
        balise = "th" if premiere_ligne_est_entete and index == 0 else "td"
        cellules_tableau = (
            table.rows[index].cells
            if index < len(table.rows)
            else []
        )
        cellules: list[str] = []
        index_colonne = 0
        while index_colonne < len(colonnes):
            colonne = colonnes[index_colonne]
            cellule = (
                cellules_tableau[colonne]
                if colonne < len(cellules_tableau)
                else None
            )
            if cellule is None:
                index_colonne += 1
                continue
            colspan = 1
            prochain = index_colonne + 1
            while (
                prochain < len(colonnes)
                and colonnes[prochain] < len(cellules_tableau)
                and cellules_tableau[colonnes[prochain]] is None
            ):
                colspan += 1
                prochain += 1
            contenu_cellule = _html_cellule(
                page,
                cellule,
                ligne[colonne] if colonne < len(ligne) else "",
            )
            attribut = f' colspan="{colspan}"' if colspan > 1 else ""
            cellules.append(f"<{balise}{attribut}>{contenu_cellule}</{balise}>")
            index_colonne = prochain
        lignes_html.append(f"<tr>{''.join(cellules)}</tr>")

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


def _html_contenu_page(
    blocs: list[dict[str, Any]],
    tables: list[Any],
    page: Any,
    figures: list[dict[str, Any]] | None = None,
) -> str:
    figures = figures or []
    if not tables and not figures:
        return _html_page_sans_tableaux(blocs)
    elements: list[tuple[float, float, str]] = []
    blocs_texte = [
        bloc
        for bloc in blocs
        if bloc.get("type") == 0
        and not any(_bloc_dans_table(bloc, table.bbox) for table in tables)
        and not any(_bloc_dans_table(bloc, figure["bbox"]) for figure in figures)
    ]
    taille_reference = _taille_reference(blocs_texte)
    for bloc in blocs_texte:
        html = _html_blocs_semantiques([bloc], taille_reference)
        if html:
            bbox = bloc.get("bbox", (0, 0, 0, 0))
            elements.append((bbox[1], bbox[0], html))

    for table in tables:
        html = _html_tableau(table, page)
        if html:
            elements.append((table.bbox[1], table.bbox[0], html))

    for figure in figures:
        elements.append((
            figure["bbox"].y0,
            figure["bbox"].x0,
            figure["html"],
        ))

    elements.sort(key=lambda element: (element[0], element[1]))
    return "\n".join(html for _, _, html in elements)


def _html_tableau_detecte(
    table: Any,
    page: Any,
    titre: str = "",
) -> str:
    html = _html_tableau(table, page)
    if not html:
        return ""
    caption = f"<caption>{escape(titre)}</caption>" if titre else ""
    return html.replace("<table>", f"<table>{caption}", 1)

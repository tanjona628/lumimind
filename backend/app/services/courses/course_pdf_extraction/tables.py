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
    ignorer_lignes_vides: bool = False,
) -> ScoreStructure:
    donnees = _donnees_tableau(page, table)
    if ignorer_lignes_vides:
        donnees = [
            ligne
            for ligne in donnees
            if any(cellule.strip() for cellule in ligne)
        ]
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
    return [
        table
        for table, _ in _collecter_candidats_tableaux(page, zone, config)
    ]


def _collecter_candidats_tableaux(
    page: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> list[tuple[Any, bool]]:
    tables_lignes = _trouver_tables(page, zone)
    tables_texte = _trouver_tables(page, zone, strategy="text", min_words_vertical=2)
    resultat: list[tuple[Any, bool]] = []
    rectangles: set[tuple[int, int, int, int]] = set()

    def ajouter(table: Any, est_tableau_ligne: bool) -> None:
        bbox = pymupdf.Rect(table.bbox)
        cle = tuple(round(valeur / config.tolerance_trait) for valeur in bbox)
        if cle not in rectangles:
            rectangles.add(cle)
            resultat.append((table, est_tableau_ligne))

    for table in tables_lignes:
        ajouter(table, True)

    rectangles_lignes = [pymupdf.Rect(table.bbox) for table in tables_lignes]
    for table in tables_texte:
        bbox = pymupdf.Rect(table.bbox)
        if any(
            (bbox & rectangle).get_area()
            >= min(bbox.get_area(), rectangle.get_area()) * 0.8
            for rectangle in rectangles_lignes
            if bbox.get_area() > 0 and rectangle.get_area() > 0
        ):
            continue
        ajouter(table, False)

    return resultat


def _preparer_tableaux(
    page: Any,
    zone: pymupdf.Rect,
    config: ConfigExtraction = CONFIG,
) -> list[dict[str, Any]]:
    candidats = []
    for table, est_tableau_ligne in _collecter_candidats_tableaux(page, zone, config):
        score = _score_structure(
            table,
            page,
            config,
            ignorer_lignes_vides=not est_tableau_ligne,
        )
        rejet_initial = score.rejet
        if not est_tableau_ligne:
            donnees = [
                ligne
                for ligne in _donnees_tableau(page, table)
                if any(cellule.strip() for cellule in ligne)
            ]
            nombre_colonnes = max((len(ligne) for ligne in donnees), default=0)
            taux_colonnes = [
                sum(
                    bool(ligne[colonne].strip())
                    for ligne in donnees
                    if colonne < len(ligne)
                ) / max(len(donnees), 1)
                for colonne in range(nombre_colonnes)
            ]
            if (
                len(donnees) < 3
                or any(sum(bool(cellule.strip()) for cellule in ligne) < 2 for ligne in donnees)
                or min(taux_colonnes, default=0.0) < 0.6
            ):
                continue
        if (
            est_tableau_ligne
            and score.rejet == "mots traversant une frontière de colonne"
            and score.mots_traversants <= 0.07
        ):
            score = ScoreStructure(
                score=score.score,
                rejet=None,
                remplissage=score.remplissage,
                mots_traversants=score.mots_traversants,
                regularite=score.regularite,
                colonnes=score.colonnes,
                texte_court=score.texte_court,
            )
        if (
            est_tableau_ligne
            and score.rejet == "colonne trop peu remplie"
            and score.score >= 0.6
        ):
            score = ScoreStructure(
                score=score.score,
                rejet=None,
                remplissage=score.remplissage,
                mots_traversants=score.mots_traversants,
                regularite=score.regularite,
                colonnes=score.colonnes,
                texte_court=score.texte_court,
            )
        if (
            not est_tableau_ligne
            and (
                score.rejet == "mots traversant une frontière de colonne"
                or score.score < config.seuil_structure
            )
        ):
            continue
        candidats.append({
            "table": table,
            "score": score,
            "type": (
                "tableau"
                if est_tableau_ligne
                and rejet_initial == "colonne trop peu remplie"
                and score.score >= 0.6
                else _decider({"score": score}, config)
            ),
            "bbox": _bounds_tableau(table),
        })
    return candidats


def _html_cellule(page: Any, rectangle: Any, texte_secours: str) -> str:
    if rectangle is None:
        return escape(texte_secours).replace("\n", "<br>")

    cellule = pymupdf.Rect(rectangle)
    mots = page.get_text("words", sort=True)
    debordement = any(
        cellule.x0 <= float(mot[0]) < cellule.x1
        and cellule.y0 <= (float(mot[1]) + float(mot[3])) / 2 <= cellule.y1
        and float(mot[2]) > cellule.x1 + 0.5
        for mot in mots
    )
    if debordement:
        lignes: dict[tuple[int, int], list[str]] = {}
        for mot in mots:
            if (
                cellule.x0 <= float(mot[0]) < cellule.x1
                and cellule.y0 <= (float(mot[1]) + float(mot[3])) / 2 <= cellule.y1
            ):
                lignes.setdefault((int(mot[5]), int(mot[6])), []).append(str(mot[4]))
        contenu_deborde = "<br>".join(
            escape(" ".join(ligne)) for ligne in lignes.values()
        )
        if contenu_deborde:
            return contenu_deborde

    contenu = page.get_text(
        "rawdict",
        clip=cellule,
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
    colonnes = list(range(nombre_colonnes))
    lignes_html: list[str] = []
    premiere_ligne = True
    for index, ligne in enumerate(donnees):
        if not any(cellule.strip() for cellule in ligne):
            continue
        balise = "th" if premiere_ligne_est_entete and premiere_ligne else "td"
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
        premiere_ligne = False

    if premiere_ligne_est_entete:
        entete_html = lignes_html.pop(0)
        corps_html = f"<tbody>{''.join(lignes_html)}</tbody>" if lignes_html else ""
        return f"<table><thead>{entete_html}</thead>{corps_html}</table>"
    return f"<table><tbody>{''.join(lignes_html)}</tbody></table>"


def _aire_chevauchement(premiere: Any, seconde: Any) -> float:
    return (pymupdf.Rect(premiere) & pymupdf.Rect(seconde)).get_area()


def _element_texte(
    bloc: dict[str, Any],
    lignes: list[dict[str, Any]],
) -> dict[str, Any]:
    rectangles = [pymupdf.Rect(ligne["bbox"]) for ligne in lignes]
    return {
        **bloc,
        "bbox": (
            min(rectangle.x0 for rectangle in rectangles),
            min(rectangle.y0 for rectangle in rectangles),
            max(rectangle.x1 for rectangle in rectangles),
            max(rectangle.y1 for rectangle in rectangles),
        ),
        "lines": lignes,
    }


def _fraction_mot_dans_zones(mot: Any, zones: list[pymupdf.Rect]) -> float:
    rectangle = pymupdf.Rect(mot[:4])
    aire = rectangle.get_area()
    if aire <= 0:
        return 0.0
    return max(
        (_aire_chevauchement(rectangle, zone) / aire for zone in zones),
        default=0.0,
    )


def _segments_ligne_hors_zones(
    page: Any,
    ligne: dict[str, Any],
    zones: list[pymupdf.Rect],
) -> list[dict[str, Any]]:
    rectangle_ligne = pymupdf.Rect(ligne["bbox"])
    mots = page.get_text("words", clip=rectangle_ligne, sort=True)
    mots_ligne = [
        mot
        for mot in mots
        if rectangle_ligne.y0
        <= (float(mot[1]) + float(mot[3])) / 2
        <= rectangle_ligne.y1
    ]
    retenus = [
        mot
        for mot in mots_ligne
        if _fraction_mot_dans_zones(mot, zones) < 0.5
    ]
    if len(retenus) == len(mots_ligne):
        return [ligne]

    segments: list[list[Any]] = []
    for mot in retenus:
        if segments:
            fin_precedent = float(segments[-1][-1][2])
            debut_courant = float(mot[0])
            y_centre = (float(mot[1]) + float(mot[3])) / 2
            if any(
                zone.x0 < debut_courant
                and zone.x1 > fin_precedent
                and zone.y0 <= y_centre <= zone.y1
                for zone in zones
            ):
                segments.append([])
        if not segments:
            segments.append([])
        segments[-1].append(mot)

    resultat = []
    for segment in segments:
        if not segment:
            continue
        spans = []
        for index, mot in enumerate(segment):
            rectangle_mot = pymupdf.Rect(mot[:4])
            centre_x = (rectangle_mot.x0 + rectangle_mot.x1) / 2
            centre_y = (rectangle_mot.y0 + rectangle_mot.y1) / 2
            span_source = next(
                (
                    span
                    for span in ligne.get("spans", [])
                    if pymupdf.Rect(span["bbox"]).contains((centre_x, centre_y))
                ),
                {},
            )
            spans.append({
                **span_source,
                "bbox": tuple(rectangle_mot),
                "text": str(mot[4]) + (" " if index < len(segment) - 1 else ""),
            })
        rectangle_segment = pymupdf.Rect(segment[0][:4])
        for mot in segment[1:]:
            rectangle_segment |= pymupdf.Rect(mot[:4])
        resultat.append({
            **ligne,
            "bbox": tuple(rectangle_segment),
            "spans": spans,
        })
    return resultat


def _blocs_texte_hors_zones(
    bloc: dict[str, Any],
    page: Any,
    zones: list[pymupdf.Rect],
) -> list[dict[str, Any]]:
    groupes_lignes: list[list[dict[str, Any]]] = []
    groupe_courant: list[dict[str, Any]] = []
    a_ete_decoupe = False

    for ligne in bloc.get("lines", []):
        rectangle_ligne = pymupdf.Rect(ligne["bbox"])
        zones_ligne = [
            zone for zone in zones
            if _aire_chevauchement(rectangle_ligne, zone) > 0
        ]
        if not zones_ligne:
            groupe_courant.append(ligne)
            continue

        segments = _segments_ligne_hors_zones(page, ligne, zones_ligne)
        if segments != [ligne]:
            a_ete_decoupe = True
            if groupe_courant:
                groupes_lignes.append(groupe_courant)
                groupe_courant = []
            groupes_lignes.extend([[segment] for segment in segments])
        else:
            groupe_courant.append(ligne)

    if groupe_courant:
        groupes_lignes.append(groupe_courant)
    if not a_ete_decoupe:
        return [bloc]
    return [_element_texte(bloc, lignes) for lignes in groupes_lignes if lignes]


def _html_contenu_page(
    blocs: list[dict[str, Any]],
    tables: list[Any],
    page: Any,
    figures: list[dict[str, Any]] | None = None,
) -> str:
    figures = figures or []
    if not tables and not figures:
        return _html_page_sans_tableaux(blocs)
    zones = [
        pymupdf.Rect(table.bbox) for table in tables
    ] + [
        pymupdf.Rect(figure["bbox"]) for figure in figures
    ]
    elements: list[tuple[float, float, str]] = []
    blocs_texte = [
        element
        for bloc in blocs
        if bloc.get("type") == 0
        for element in _blocs_texte_hors_zones(bloc, page, zones)
    ]
    taille_reference = _taille_reference(blocs_texte)
    for bloc in blocs_texte:
        html = _html_blocs_semantiques([bloc], taille_reference)
        if html:
            bbox = bloc.get("bbox", (0, 0, 0, 0))
            elements.append(((bbox[1] + bbox[3]) / 2, bbox[0], html))

    for table in tables:
        html = _html_tableau(table, page)
        if html:
            bbox = pymupdf.Rect(table.bbox)
            elements.append(((bbox.y0 + bbox.y1) / 2, bbox.x0, html))

    for figure in figures:
        bbox = pymupdf.Rect(figure["bbox"])
        elements.append((
            (bbox.y0 + bbox.y1) / 2,
            bbox.x0,
            figure["html"],
        ))

    elements.sort(key=lambda element: element[0])
    elements_ordonnes: list[tuple[float, float, str]] = []
    groupe: list[tuple[float, float, str]] = []
    for element in elements:
        if groupe and element[0] - groupe[0][0] > 6.0:
            elements_ordonnes.extend(sorted(groupe, key=lambda item: item[1]))
            groupe = []
        groupe.append(element)
    elements_ordonnes.extend(sorted(groupe, key=lambda item: item[1]))
    return "\n".join(html for _, _, html in elements_ordonnes)


def _html_tableau_detecte(
    table: Any,
    page: Any,
    titre: str = "",
) -> str:
    html = _html_tableau(table, page)
    if not html:
        return ""
    caption = f"<caption>{escape(titre)}</caption>" if titre else ""
    if titre:
        html = html.replace("<th>", "<td>").replace("</th>", "</td>")
    return html.replace("<table>", f"<table>{caption}", 1)

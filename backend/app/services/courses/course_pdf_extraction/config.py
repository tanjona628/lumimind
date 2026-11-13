"""Configuration de l'extraction des PDF de cours."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ConfigExtraction:
    seuil_structure: float = 0.75
    min_lignes: int = 2
    min_colonnes: int = 2
    min_cellules_remplies: int = 4
    taux_remplissage_min: float = 0.5
    taux_colonne_min: float = 0.4
    mots_traversants_max: float = 0.0
    longueur_cellule_moyenne_max: int = 120
    poids_remplissage: float = 0.25
    poids_mots_traversants: float = 0.30
    poids_regularite: float = 0.20
    poids_colonnes: float = 0.15
    poids_texte_court: float = 0.10
    tolerance_trait: float = 2.0
    marge_tableau: float = 6.0
    marge_figure: float = 6.0
    marge_figure_horizontale: float = 6.0
    marge_finale: float = 4.0
    fusion_figures: float = 20.0
    zoom_detection: float = 2.0
    aire_min_cv_px: int = 5000
    fusion_cv_px: int = 18
    couverture_texte_cv_max: float = 0.30
    marge_cv: float = 55.0
    aire_max_cv: float = 0.90
    distance_legende_au_dessus: float = 150.0
    distance_legende_en_dessous: float = 80.0
    repetition_pages_min: float = 0.60
    distance_hash_max: int = 8
    largeur_min_figure: float = 30.0
    hauteur_min_figure: float = 24.0
    aire_min_figure: float = 0.01
    aire_max_figure: float = 0.90
    recouvrement_texte_figure: float = 0.6
    distance_legende: float = 40.0
    longueur_legende_max: int = 150
    recouvrement_table_rognage: float = 0.3
    recouvrement_zone_sur_table: float = 0.5
    ratio_titre: float = 1.15
    echelle_max: float = 2.0
    taille_max_px: int = 1000


@dataclass(frozen=True)
class ScoreStructure:
    score: float
    rejet: str | None
    remplissage: float
    mots_traversants: float
    regularite: float
    colonnes: float
    texte_court: float

CONFIG = ConfigExtraction()

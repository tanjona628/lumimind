"""Compatibilité historique : les référentiels PLPF sont définis dans entities.py."""

from app.models.entities import Fonction, LigneProduction, Plan, Processus

__all__ = ["Fonction", "LigneProduction", "Plan", "Processus"]

"""Service de generation de cours par IA (BF-03)."""

from typing import Any


def generer_cours(cadrage: dict[str, Any]) -> dict[str, Any]:
    """Cree un brouillon de cours a partir d'un cadrage (placeholder).

    A connecter a un fournisseur d'IA (OpenAI, MIA, ...) ulterieurement.
    """
    if not cadrage.get("thematique"):
        raise ValueError("La thematique du cours est requise.")

    return {
        "titre": f"Formation : {cadrage['thematique'].title()}",
        "description": "Brouillon genere par l'IA.",
        "modules": [],
        "statut": "brouillon",
    }
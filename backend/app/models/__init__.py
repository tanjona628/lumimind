"""Modeles ORM de l'application (noms metier en francais)."""

from app.models.cours import Cours
from app.models.evaluation import Evaluation
from app.models.inscription import Inscription
from app.models.lecon import Lecon
from app.models.module import Module
from app.models.question import Question
from app.models.sondage import Sondage
from app.models.utilisateur import Utilisateur

__all__ = [
    "Cours",
    "Evaluation",
    "Inscription",
    "Lecon",
    "Module",
    "Question",
    "Sondage",
    "Utilisateur",
]
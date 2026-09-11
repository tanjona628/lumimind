"""Schemas Pydantic de validation (noms metier en francais)."""

from app.schemas.cours import CoursCree, CoursReponse
from app.schemas.evaluation import EvaluationCree, EvaluationReponse
from app.schemas.inscription import InscriptionCree, InscriptionReponse
from app.schemas.lecon import LeconCree, LeconReponse
from app.schemas.module import ModuleCree, ModuleReponse
from app.schemas.question import QuestionCree, QuestionReponse
from app.schemas.sondage import SondageCree, SondageReponse
from app.schemas.utilisateur import UtilisateurReponse

__all__ = [
    "CoursCree",
    "CoursReponse",
    "EvaluationCree",
    "EvaluationReponse",
    "InscriptionCree",
    "InscriptionReponse",
    "LeconCree",
    "LeconReponse",
    "ModuleCree",
    "ModuleReponse",
    "QuestionCree",
    "QuestionReponse",
    "SondageCree",
    "SondageReponse",
    "UtilisateurReponse",
]
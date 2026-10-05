"""Compatibilité historique : les modèles d’évaluation sont définis dans entities.py."""

from app.models.entities import AnswerChoice, AttemptAnswer, EvaluationAttempt, Question

__all__ = ["AnswerChoice", "AttemptAnswer", "EvaluationAttempt", "Question"]

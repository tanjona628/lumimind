"""Compatibilité historique : les modèles de formation sont définis dans entities.py."""

from app.models.entities import Enrollment, Notification, Progression, TrainingSession

__all__ = ["Enrollment", "Notification", "Progression", "TrainingSession"]

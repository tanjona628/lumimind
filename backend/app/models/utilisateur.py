"""Compatibilité historique : les modèles utilisateur sont définis dans entities.py."""

from app.models.entities import LearnerProfile, ManagerProfile, Role, User, UserRole

__all__ = ["LearnerProfile", "ManagerProfile", "Role", "User", "UserRole"]

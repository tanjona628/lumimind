"""Dépendances partagées par les routes de cours."""

from typing import Any

from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import RoleChecker, decode_access_token
from app.models.utilisateur import User
from app.services.identity.utilisateur_service import local_user

allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_user = RoleChecker(["apprenant", "manager", "admin", "superadmin"])


def current_user(
    db: Session = Depends(obtenir_session),
    payload: dict[str, Any] = Depends(decode_access_token),
) -> User:
    """Utilisateur local correspondant au jeton, provisionné si nécessaire."""
    return local_user(db, payload)

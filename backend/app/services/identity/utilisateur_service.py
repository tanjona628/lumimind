"""Provisionnement des utilisateurs locaux depuis le jeton Keycloak."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.utilisateur import User


def user_id(payload: dict[str, Any]) -> str:
    return str(payload.get("sub") or "")


def matricule_from_payload(payload: dict[str, Any]) -> str | None:
    value = payload.get("matricule") or payload.get("preferred_username")
    if isinstance(value, (str, int)) and not isinstance(value, bool):
        matricule = str(value).strip()
        return matricule or None
    return None


def local_user(db: Session, payload: dict[str, Any]) -> User:
    """Recherche l'utilisateur local ou le provisionne à la volée depuis le JWT."""
    subject = user_id(payload)
    if not subject:
        raise HTTPException(
            status_code=401, detail="Le jeton ne contient pas de sujet utilisateur."
        )

    user = db.scalar(select(User).where(User.keycloak_subject == subject))
    matricule = matricule_from_payload(payload)
    if user is not None:
        if payload.get("matricule") and user.matricule != matricule:
            user.matricule = matricule[:100] if matricule else None
        elif not user.matricule and matricule:
            user.matricule = matricule[:100]
        return user

    username = str(payload.get("preferred_username") or payload.get("name") or subject)
    user = User(
        keycloak_subject=subject,
        nom=str(payload.get("family_name") or username)[:150],
        prenom=str(payload.get("given_name") or "")[:150] or None,
        email=str(payload.get("email") or f"{subject}@keycloak.local")[:255],
        matricule=matricule[:100] if matricule else None,
    )
    db.add(user)
    db.flush()
    return user

from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import get_roles
from app.models.entities import Survey, User
from app.routers.courses.dependencies import current_user
from app.services.identity.user_access_service import manager_can_manage_survey


def require_survey_manager_scope(
    survey_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> None:
    survey = db.get(Survey, survey_id)
    if survey is None:
        raise HTTPException(status_code=404, detail="Sondage introuvable.")
    if {"admin", "superadmin"}.intersection(roles):
        return
    if "manager" in roles and manager_can_manage_survey(
        db, user.matricule, survey.settings or {}
    ):
        return
    raise HTTPException(status_code=404, detail="Sondage introuvable.")

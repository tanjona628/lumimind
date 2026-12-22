from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.base import obtenir_session
from app.dependencies import get_roles
from app.models.entities import Processus, Reclamation, User
from app.routers.courses.dependencies import allow_user, current_user
from app.services.identity.user_access_service import manager_scopes

router = APIRouter(prefix="/api/reclamations", tags=["Réclamations"])

ReclamationStatus = Literal["EN_COURS", "RESOLUE", "REJETEE"]
ReclamationType = Literal[
    "Conditions de travail",
    "Retour de formation",
    "Relations professionnelles",
    "Organisation et information",
]


class ReclamationCreate(BaseModel):
    processus_id: str = Field(min_length=1, max_length=36)
    type_reclamation: ReclamationType
    titre: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=10, max_length=5000)

    @field_validator("titre")
    @classmethod
    def titre_non_vide(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Le sujet doit contenir au moins 3 caractères.")
        return value

    @field_validator("description")
    @classmethod
    def description_non_vide(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 10:
            raise ValueError("La description doit contenir au moins 10 caractères.")
        return value


class ReclamationUpdate(BaseModel):
    statut: ReclamationStatus
    reponse: str = Field(min_length=1, max_length=5000)

    @field_validator("reponse")
    @classmethod
    def reponse_non_vide(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("La réponse ne peut pas être vide.")
        return value


class ReclamationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    cours_titre: str | None
    processus_id: str
    processus_label: str
    utilisateur_id: str
    utilisateur_nom: str
    utilisateur_matricule: str | None
    type_reclamation: str
    titre: str
    description: str
    statut: str
    reponse: str | None
    cree_le: datetime
    modifie_le: datetime


def _read_reclamation(item: Reclamation) -> dict[str, object]:
    return {
        "id": item.id,
        "cours_titre": item.cours.titre if item.cours else None,
        "processus_id": item.processus_id,
        "processus_label": item.processus.libelle,
        "utilisateur_id": item.utilisateur_id,
        "utilisateur_nom": " ".join(
            part for part in (item.utilisateur.prenom, item.utilisateur.nom) if part
        ),
        "utilisateur_matricule": item.utilisateur.matricule,
        "type_reclamation": item.type_reclamation,
        "titre": item.titre,
        "description": item.description,
        "statut": item.statut,
        "reponse": item.reponse,
        "cree_le": item.cree_le,
        "modifie_le": item.modifie_le,
    }


@router.post("", response_model=ReclamationRead, status_code=status.HTTP_201_CREATED)
def create_reclamation(
    payload: ReclamationCreate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    _: None = Depends(allow_user),
):
    if not {"apprenant", "manager", "admin", "superadmin"}.intersection(roles):
        raise HTTPException(status_code=403, detail="Vous n’êtes pas autorisé à déposer une réclamation.")

    processus = db.get(Processus, payload.processus_id)
    if processus is None or not processus.actif:
        raise HTTPException(status_code=404, detail="Processus introuvable ou inactif.")

    item = Reclamation(
        processus_id=processus.id,
        utilisateur_id=user.id,
        type_reclamation=payload.type_reclamation,
        titre=payload.titre.strip(),
        description=payload.description.strip(),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _read_reclamation(item)


@router.get("", response_model=list[ReclamationRead])
def list_reclamations(
    vue: Literal["apprenant", "gestion"] = Query("apprenant"),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    _: None = Depends(allow_user),
):
    statement = (
        select(Reclamation)
        .options(
            joinedload(Reclamation.cours),
            joinedload(Reclamation.processus),
            joinedload(Reclamation.utilisateur),
        )
        .order_by(Reclamation.modifie_le.desc(), Reclamation.cree_le.desc())
    )
    if vue == "apprenant":
        if not {"apprenant", "manager", "admin", "superadmin"}.intersection(roles):
            raise HTTPException(status_code=403, detail="Accès réservé aux utilisateurs connectés.")
        statement = statement.where(Reclamation.utilisateur_id == user.id)
    else:
        if not {"manager", "admin", "superadmin"}.intersection(roles):
            raise HTTPException(status_code=403, detail="Accès réservé aux gestionnaires.")
        if not {"admin", "superadmin"}.intersection(roles):
            process_ids = {
                scope.processus_id for scope in manager_scopes(db, user.matricule)
            }
            if process_ids:
                statement = statement.where(
                    or_(
                        Reclamation.utilisateur_id == user.id,
                        Reclamation.processus_id.in_(process_ids),
                    )
                )
            else:
                statement = statement.where(Reclamation.utilisateur_id == user.id)

    return [_read_reclamation(item) for item in db.scalars(statement).unique().all()]


@router.patch("/{reclamation_id}", response_model=ReclamationRead)
def update_reclamation(
    reclamation_id: str,
    payload: ReclamationUpdate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    _: None = Depends(allow_user),
):
    if not {"manager", "admin", "superadmin"}.intersection(roles):
        raise HTTPException(status_code=403, detail="Accès réservé aux gestionnaires.")

    item = db.scalar(
        select(Reclamation)
        .options(
            joinedload(Reclamation.cours),
            joinedload(Reclamation.processus),
            joinedload(Reclamation.utilisateur),
        )
        .where(Reclamation.id == reclamation_id)
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Réclamation introuvable.")

    is_admin = bool({"admin", "superadmin"}.intersection(roles))
    manager_process_ids = {
        scope.processus_id for scope in manager_scopes(db, user.matricule)
    }
    if not is_admin and item.processus_id not in manager_process_ids:
        raise HTTPException(status_code=403, detail="Cette réclamation est hors de votre périmètre.")

    item.statut = payload.statut
    item.reponse = payload.reponse.strip()
    item.traite_par_id = user.id
    item.modifie_le = datetime.now(timezone.utc)
    db.commit()
    db.refresh(item)
    return _read_reclamation(item)

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.base import obtenir_session
from app.dependencies import get_roles
from app.env.env import parametres
from app.models.entities import Processus, Reclamation, TypeReclamation, User, UserRoleAssignment
from app.routers.courses.dependencies import allow_user, current_user
from app.services.identity.user_access_service import (
    manager_scopes,
    reclamation_responsable_scopes,
)
from app.services.notifications.reclamation import notifier_responsable

router = APIRouter(prefix="/api/reclamations", tags=["Réclamations"])
logger = logging.getLogger(__name__)

ReclamationStatus = Literal["EN_COURS", "RESOLUE", "REJETEE"]


class ReclamationCreate(BaseModel):
    processus_id: str = Field(min_length=1, max_length=36)
    type_reclamation: str = Field(min_length=3, max_length=80)
    titre: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=10, max_length=5000)
    responsable_matricule: str | None = None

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

    @field_validator("type_reclamation")
    @classmethod
    def type_reclamation_non_vide(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Le type de réclamation est requis.")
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
    responsable_matricule: str | None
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
        "responsable_matricule": item.responsable_matricule,
        "cree_le": item.cree_le,
        "modifie_le": item.modifie_le,
    }


class TypeReclamationCreate(BaseModel):
    libelle: str = Field(min_length=3, max_length=80)

    @field_validator("libelle")
    @classmethod
    def libelle_non_vide(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Le libellé doit contenir au moins 3 caractères.")
        return value


class TypeReclamationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    libelle: str
    actif: bool
    cree_le: datetime


@router.get("/types", response_model=list[TypeReclamationRead])
def list_types_reclamation(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    _: None = Depends(allow_user),
):
    return db.scalars(
        select(TypeReclamation)
        .where(TypeReclamation.actif.is_(True))
        .order_by(TypeReclamation.libelle)
    ).all()


@router.post(
    "/types",
    response_model=TypeReclamationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_type_reclamation(
    payload: TypeReclamationCreate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    _: None = Depends(allow_user),
):
    if not {"admin", "superadmin"}.intersection(roles):
        raise HTTPException(status_code=403, detail="Accès réservé aux administrateurs.")

    existe = db.scalar(
        select(TypeReclamation).where(
            func.lower(TypeReclamation.libelle) == payload.libelle.lower()
        )
    )
    if existe is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ce type de réclamation existe déjà.",
        )

    item = TypeReclamation(libelle=payload.libelle, actif=True)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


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
    if processus is None:
        processus = db.scalar(
            select(Processus).where(Processus.source_gpao_id == payload.processus_id)
        )
    if processus is None:
        try:
            from app.core.gpao import obtenir_session_gpao_optionnelle
            from app.services.integrations.plpf_references import sync_reference

            gpao_gen = obtenir_session_gpao_optionnelle()
            gpao = next(gpao_gen)
            try:
                if gpao is not None:
                    processus = sync_reference(db, gpao, "processus", payload.processus_id)
                    db.commit()
            finally:
                gpao_gen.close()
        except Exception:
            processus = None
    if processus is None or not processus.actif:
        raise HTTPException(status_code=404, detail="Processus introuvable ou inactif.")

    type_reclamation = db.scalar(
        select(TypeReclamation).where(
            func.lower(TypeReclamation.libelle) == payload.type_reclamation.lower(),
            TypeReclamation.actif.is_(True),
        )
    )
    if type_reclamation is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ce type de réclamation n'est pas disponible.",
        )

    responsable_matricule = payload.responsable_matricule
    if not responsable_matricule:
        scope = db.scalar(
            select(UserRoleAssignment).where(
                UserRoleAssignment.role_code == "reclamation_responsable",
                UserRoleAssignment.processus_id == processus.id,
            )
        )
        if scope is not None:
            responsable_matricule = scope.matricule

    item = Reclamation(
        processus_id=processus.id,
        utilisateur_id=user.id,
        type_reclamation=type_reclamation.libelle,
        titre=payload.titre.strip(),
        description=payload.description.strip(),
        responsable_matricule=responsable_matricule,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    try:
        notifier_responsable(
            db,
            item,
            destinataire_force=parametres.mail_test_destinataire,
        )
    except Exception:
        logger.exception(
            "Échec de l'email de notification pour la réclamation %s", item.id
        )
    return _read_reclamation(item)


@router.get("", response_model=list[ReclamationRead])
def list_reclamations(
    vue: Literal["apprenant", "gestion", "responsable"] = Query("apprenant"),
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
    elif vue == "responsable":
        if not {"admin", "superadmin", "reclamation_responsable"}.intersection(roles):
            raise HTTPException(status_code=403, detail="Accès réservé aux responsables.")
        if not {"admin", "superadmin"}.intersection(roles):
            statement = statement.where(Reclamation.responsable_matricule == user.matricule)
    else:
        if not {
            "manager",
            "admin",
            "superadmin",
            "reclamation_responsable",
        }.intersection(roles):
            raise HTTPException(status_code=403, detail="Accès réservé aux gestionnaires.")
        if not {"admin", "superadmin"}.intersection(roles):
            process_ids = {
                scope.processus_id for scope in manager_scopes(db, user.matricule)
            }
            process_ids.update(
                scope.processus_id
                for scope in reclamation_responsable_scopes(db, user.matricule)
            )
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
    if not {
        "manager",
        "admin",
        "superadmin",
        "reclamation_responsable",
    }.intersection(roles):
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
    manager_process_ids.update(
        scope.processus_id
        for scope in reclamation_responsable_scopes(db, user.matricule)
    )
    if not is_admin and item.processus_id not in manager_process_ids:
        raise HTTPException(status_code=403, detail="Cette réclamation est hors de votre périmètre.")

    item.statut = payload.statut
    item.reponse = payload.reponse.strip()
    item.traite_par_id = user.id
    item.modifie_le = datetime.now(timezone.utc)
    db.commit()
    db.refresh(item)
    return _read_reclamation(item)

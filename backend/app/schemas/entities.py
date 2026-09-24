from datetime import datetime
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PlpfIds(ApiModel):
    processus_id: str
    ligne_id: str
    plan_id: str
    fonction_id: str


class CourseCreate(PlpfIds):
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    objectifs: str | None = None
    public_cible: str | None = None
    niveau: str | None = None
    ton: str | None = None
    cree_par: str


class CourseRead(CourseCreate):
    id: str
    statut: str
    cree_le: datetime


class LessonCreate(ApiModel):
    cours_id: str
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class DocumentCreate(PlpfIds):
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    thematique: str | None = None
    mots_cles: str | None = None
    cree_par: str


class DocumentVersionRead(ApiModel):
    id: str
    document_id: str
    numero_version: int
    nom_fichier: str
    mime_type: str
    taille_octets: int
    hash_sha256: str
    commentaire: str | None = None
    depose_par: str
    date_upload: datetime


class DocumentRead(DocumentCreate):
    id: str
    statut: str
    cree_le: datetime
    version_courante_id: str | None = None
    versions: list[DocumentVersionRead] = []


class ValidationCreate(ApiModel):
    cours_id: str
    niveau: int = Field(ge=1, le=2)
    statut: str
    commentaire: str | None = None
    valide_par: str | None = None


class HistoryRead(ApiModel):
    id: str
    document_id: str | None = None
    version_id: str | None = None
    utilisateur_id: str
    action: str
    ip_adresse: str | None = None
    details: dict = {}
    date_action: datetime


class SessionCreate(ApiModel):
    cours_id: str
    titre_annonce: str = Field(min_length=1, max_length=255)
    date_debut: datetime | None = None
    date_fin: datetime | None = None
    statut: str = "BROUILLON"


class EnrollmentCreate(ApiModel):
    session_id: str
    apprenant_id: str


class ProgressionUpdate(ApiModel):
    inscription_id: str
    lecon_id: str
    statut: str
    temps_passe_secondes: int = Field(default=0, ge=0)
    date_debut: datetime | None = None
    date_fin: datetime | None = None

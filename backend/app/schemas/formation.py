from datetime import datetime

from pydantic import Field

from app.schemas.base import ApiModel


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

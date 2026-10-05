from datetime import datetime

from pydantic import Field

from app.schemas.base import ApiModel, PlpfIds


class CourseCreate(PlpfIds):
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    objectifs: str | None = None
    public_cible: str | None = None
    niveau: str | None = None
    ton: str | None = None
    # Renseigné côté route à partir du jeton : le client ne l'envoie pas.
    cree_par: str | None = None


class CourseRead(CourseCreate):
    id: str
    statut: str
    cree_le: datetime
    cree_par: str


class LessonCreate(ApiModel):
    cours_id: str
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class LessonRead(LessonCreate):
    id: str
    statut: str


class ValidationCreate(ApiModel):
    cours_id: str
    niveau: int = Field(ge=1, le=2)
    statut: str
    commentaire: str | None = None
    valide_par: str | None = None

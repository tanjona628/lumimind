from datetime import datetime
from urllib.parse import urlsplit

from pydantic import Field, field_validator

from app.schemas.base import ApiModel


class LessonCreate(ApiModel):
    cours_id: str
    module_id: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class LessonRead(LessonCreate):
    id: str
    statut: str


class CourseLessonCreate(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class CourseModuleCreate(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    lecons: list[CourseLessonCreate] = Field(min_length=1, max_length=100)


class CourseModuleLessonRead(ApiModel):
    id: str
    cours_id: str
    module_id: str | None = None
    titre: str
    ordre: int
    contenu_texte: str | None = None
    duree_estimee: int | None = None
    statut: str


class CourseModuleRead(ApiModel):
    id: str
    cours_id: str
    titre: str
    ordre: int
    lecons: list[CourseModuleLessonRead] = Field(default_factory=list)


class CourseAssignmentRead(ApiModel):
    id: str = Field(validation_alias="utilisateur_id")
    matricule: str | None = None
    nom: str


class CourseCreate(ApiModel):
    processus_id: str
    ligne_id: str | None = None
    plan_id: str | None = None
    fonction_id: str | None = None
    assignation_id: str | None = Field(default=None, min_length=1, max_length=255)
    assignation_ids: list[str] = Field(default_factory=list, max_length=100)
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    objectifs: str | None = None
    public_cible: str | None = None
    niveau: str | None = None
    ton: str | None = None
    pdf_url: str | None = Field(default=None, max_length=2048)
    # Renseigné côté route à partir du jeton : le client ne l'envoie pas.
    cree_par: str | None = None
    modules: list[CourseModuleCreate] = Field(default_factory=list, max_length=100)

    @field_validator("pdf_url")
    @classmethod
    def validate_pdf_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        normalized = value.strip()
        parsed = urlsplit(normalized)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("Le lien PDF doit être une URL HTTP ou HTTPS valide.")
        return normalized


class CourseRead(CourseCreate):
    id: str
    statut: str
    numero_version: int = 0
    commentaire_correction: str | None = None
    cree_le: datetime
    cree_par: str
    assignation_matricule: str | None = None
    assignation_nom: str | None = None
    assignations: list[CourseAssignmentRead] = Field(default_factory=list)
    lecons: list[LessonRead] = Field(default_factory=list)
    modules: list[CourseModuleRead] = Field(default_factory=list)


class CourseListItem(CourseRead):
    """Cours de la liste enrichi des libellés et identifiants PLPF pour le filtrage."""

    processus_label: str = ''
    ligne_label: str = ''
    plan_label: str = ''
    fonction_label: str = ''
    processus_source_id: str = ''
    ligne_source_id: str = ''
    plan_source_id: str = ''
    fonction_source_id: str = ''


class CourseUpdate(ApiModel):
    titre: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    objectifs: str | None = None
    public_cible: str | None = None
    niveau: str | None = None
    ton: str | None = None
    pdf_url: str | None = Field(default=None, max_length=2048)
    processus_id: str | None = None
    ligne_id: str | None = None
    plan_id: str | None = None
    fonction_id: str | None = None
    assignation_id: str | None = Field(default=None, min_length=1, max_length=255)
    assignation_ids: list[str] | None = Field(default=None, max_length=100)
    statut: str | None = None


class CourseCorrectionRequest(ApiModel):
    commentaire: str = Field(min_length=1, max_length=4000)

    @field_validator("commentaire")
    @classmethod
    def valider_commentaire(cls, value: str) -> str:
        commentaire = value.strip()
        if not commentaire:
            raise ValueError("Le commentaire de correction est obligatoire.")
        return commentaire


class CourseVersionRead(ApiModel):
    numero_version: int
    snapshot: dict
    soumis_par: str
    soumis_le: datetime


class LessonUpdate(ApiModel):
    titre: str | None = Field(default=None, min_length=1, max_length=255)
    ordre: int | None = Field(default=None, gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)
    statut: str | None = None


class ValidationCreate(ApiModel):
    cours_id: str
    niveau: int = Field(ge=1, le=2)
    statut: str
    commentaire: str | None = None
    valide_par: str | None = None

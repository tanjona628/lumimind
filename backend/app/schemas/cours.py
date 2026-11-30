from datetime import datetime, timezone
import re
from urllib.parse import urlsplit

from pydantic import Field, ValidationInfo, field_validator

from app.schemas.base import ApiModel


def _validate_page_pdf_fin(value: int | None, info: ValidationInfo) -> int | None:
    page_start = info.data.get("page_pdf")
    if value is not None and page_start is not None and value < page_start:
        raise ValueError("La page de fin doit être supérieure ou égale à la page de début.")
    return value


def _normalize_schedule_datetime(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


class LessonCreate(ApiModel):
    cours_id: str
    module_id: str | None = None
    parent_id: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    page_pdf: int | None = Field(default=None, ge=1)
    page_pdf_fin: int | None = Field(default=None, ge=1)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)

    @field_validator("page_pdf_fin")
    @classmethod
    def valider_page_pdf_fin(cls, value: int | None, info: ValidationInfo) -> int | None:
        return _validate_page_pdf_fin(value, info)


class LessonRead(LessonCreate):
    id: str
    statut: str


class CourseLessonCreate(ApiModel):
    id: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    page_pdf: int | None = Field(default=None, ge=1)
    page_pdf_fin: int | None = Field(default=None, ge=1)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)
    sous_chapitres: list[CourseLessonCreate] = Field(default_factory=list, max_length=100)

    @field_validator("page_pdf_fin")
    @classmethod
    def valider_page_pdf_fin(cls, value: int | None, info: ValidationInfo) -> int | None:
        return _validate_page_pdf_fin(value, info)


class CourseModuleCreate(ApiModel):
    id: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    page_pdf: int | None = Field(default=None, ge=1)
    page_pdf_fin: int | None = Field(default=None, ge=1)
    contenu_texte: str | None = None
    lecons: list[CourseLessonCreate] = Field(default_factory=list, max_length=100)

    @field_validator("page_pdf_fin")
    @classmethod
    def valider_page_pdf_fin(cls, value: int | None, info: ValidationInfo) -> int | None:
        return _validate_page_pdf_fin(value, info)


class CourseDocumentRead(ApiModel):
    id: str
    nom: str
    format: str
    ordre: int
    url: str = ""
    source_modules: list[CourseModuleCreate] = Field(default_factory=list)


class CourseModuleLessonRead(ApiModel):
    id: str
    cours_id: str
    module_id: str | None = None
    parent_id: str | None = None
    titre: str
    ordre: int
    page_pdf: int | None = None
    page_pdf_fin: int | None = None
    contenu_texte: str | None = None
    duree_estimee: int | None = None
    statut: str
    sous_chapitres: list[CourseModuleLessonRead] = Field(default_factory=list)


class CourseModuleRead(ApiModel):
    id: str
    cours_id: str
    titre: str
    ordre: int
    page_pdf: int | None = None
    page_pdf_fin: int | None = None
    contenu_texte: str | None = None
    date_ouverture: datetime | None = None
    lecons: list[CourseModuleLessonRead] = Field(default_factory=list)

    @field_validator("date_ouverture", mode="before")
    @classmethod
    def normaliser_date_ouverture(cls, value: datetime | None) -> datetime | None:
        return _normalize_schedule_datetime(value)

    @field_validator("lecons", mode="before")
    @classmethod
    def garder_les_chapitres_racine(cls, value: Any) -> Any:
        lessons = value or []
        return [
            lesson
            for lesson in lessons
            if (lesson.get("parent_id") if isinstance(lesson, dict) else lesson.parent_id) is None
        ]


class ModuleContentSourceRead(ApiModel):
    type: str
    id: str
    titre: str
    page_pdf: int | None = None
    page_pdf_fin: int | None = None
    contenu_texte: str | None = None


class ModuleContentPreviewRead(ApiModel):
    cours_id: str
    cours_titre: str
    module_id: str
    module_titre: str
    document_type: str | None = None
    document_disponible: bool
    page_debut: int | None = None
    page_fin: int | None = None
    pages_pdf_analysees: list[int] = Field(default_factory=list)
    pages_pdf_sans_texte: list[int] = Field(default_factory=list)
    etat_contenu: str
    sources: list[ModuleContentSourceRead]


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
    assignation_ids: list[str] = Field(default_factory=list)
    administrateur_delegue_id: str | None = None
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
    source_modules: list[CourseModuleCreate] = Field(default_factory=list, max_length=100)

    @field_validator("pdf_url")
    @classmethod
    def validate_pdf_url(cls, value: str | None) -> str | None:
        return _validate_pdf_url(value)


def _validate_pdf_url(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    normalized = value.strip()
    if re.fullmatch(r"/api/courses/[0-9a-fA-F-]{36}/pdf", normalized):
        return normalized
    parsed = urlsplit(normalized)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Le lien du document doit être une URL HTTP ou HTTPS valide.")
    return normalized


class CourseCreateRequest(CourseCreate):
    assigner_tous_utilisateurs: bool = False
    assignation_groupe_ids: list[str] = Field(default_factory=list, max_length=100)
    assignation_exclue_ids: list[str] = Field(default_factory=list)


class CourseRead(CourseCreate):
    id: str
    processus_label: str = ''
    docx_url: str | None = None
    pptx_url: str | None = None
    xlsx_url: str | None = None
    statut: str
    date_publication_prevue: datetime | None = None
    date_fin_acces: datetime | None = None
    duree_quiz_minutes: int | None = Field(default=None, ge=1, le=600)
    publie_le: datetime | None = None
    numero_version: int = 0
    commentaire_correction: str | None = None
    cree_le: datetime
    cree_par: str
    assignation_ids: list[str] = Field(default_factory=list)
    assignation_utilisateur_ids: list[str] = Field(default_factory=list)
    assignation_groupe_ids: list[str] = Field(default_factory=list)
    assigner_tous_utilisateurs: bool = False
    assignation_exclue_ids: list[str] = Field(default_factory=list)
    assignation_matricule: str | None = None
    assignation_nom: str | None = None
    assignations: list[CourseAssignmentRead] = Field(default_factory=list)
    lecons: list[LessonRead] = Field(default_factory=list)
    modules: list[CourseModuleRead] = Field(default_factory=list)
    source_modules: list[CourseModuleCreate] = Field(default_factory=list)
    documents: list[CourseDocumentRead] = Field(default_factory=list)

    @field_validator("date_publication_prevue", "date_fin_acces", "publie_le", mode="before")
    @classmethod
    def normaliser_dates_publication(cls, value: datetime | None) -> datetime | None:
        return _normalize_schedule_datetime(value)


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
    assignation_ids: list[str] | None = None
    administrateur_delegue_id: str | None = None
    modules: list[CourseModuleCreate] | None = Field(default=None, max_length=100)
    source_modules: list[CourseModuleCreate] | None = Field(default=None, max_length=100)
    statut: str | None = None

    @field_validator("pdf_url")
    @classmethod
    def validate_pdf_url(cls, value: str | None) -> str | None:
        return _validate_pdf_url(value)


class CourseScheduleModule(ApiModel):
    id: str
    date_ouverture: datetime | None = None


class CourseScheduleUpdate(ApiModel):
    date_publication_prevue: datetime | None = None
    date_fin_acces: datetime | None = None
    modules: list[CourseScheduleModule] = Field(default_factory=list, max_length=100)
    assignation_ids: list[str] | None = Field(default=None, max_length=10000)
    assignation_groupe_ids: list[str] | None = Field(default=None, max_length=1000)
    assigner_tous_utilisateurs: bool | None = None
    assignation_exclue_ids: list[str] | None = Field(default=None, max_length=10000)

    @field_validator("date_publication_prevue", "date_fin_acces")
    @classmethod
    def publication_avec_fuseau(
        cls, value: datetime | None
    ) -> datetime | None:
        if value is not None and value.tzinfo is None:
            raise ValueError("Les dates de planification doivent inclure un fuseau horaire.")
        return value

    @field_validator("modules")
    @classmethod
    def dates_ouverture_avec_fuseau(
        cls, value: list[CourseScheduleModule]
    ) -> list[CourseScheduleModule]:
        for module in value:
            if module.date_ouverture is not None and module.date_ouverture.tzinfo is None:
                raise ValueError("Les dates d’ouverture doivent inclure un fuseau horaire.")
        return value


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
    parent_id: str | None = None
    page_pdf: int | None = Field(default=None, ge=1)
    page_pdf_fin: int | None = Field(default=None, ge=1)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)
    statut: str | None = None

    @field_validator("page_pdf_fin")
    @classmethod
    def valider_page_pdf_fin(cls, value: int | None, info: ValidationInfo) -> int | None:
        return _validate_page_pdf_fin(value, info)


class ValidationCreate(ApiModel):
    cours_id: str
    niveau: int = Field(ge=1, le=2)
    statut: str
    commentaire: str | None = None
    valide_par: str | None = None

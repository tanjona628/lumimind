from datetime import datetime
from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PlpfIds(ApiModel):
    processus_id: str
    ligne_id: str
    plan_id: str
    fonction_id: str | None = None


class CourseCreate(ApiModel):
    processus_id: str
    ligne_id: str | None = None
    plan_id: str | None = None
    fonction_id: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    objectifs: str | None = None
    public_cible: str | None = None
    niveau: str | None = None
    ton: str | None = None
    cree_par: str | None = None


class CourseSubmissionLesson(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class CourseSubmissionCreate(CourseCreate):
    matricule_validateur: str = Field(min_length=1, max_length=100)
    document_ids: list[str] = Field(default_factory=list, max_length=100)
    matricules_autorises: list[str] = Field(default_factory=list, max_length=500)
    lecons: list[CourseSubmissionLesson] = Field(default_factory=list, max_length=100)


class CourseResubmissionCreate(ApiModel):
    matricule_validateur: str = Field(min_length=1, max_length=100)
    document_ids: list[str] | None = Field(default=None, max_length=100)


class CourseAccessCreate(ApiModel):
    matricule: str = Field(min_length=1, max_length=100)


class CourseAccessBatchCreate(ApiModel):
    matricules: list[str] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def valider_matricules_uniques(self) -> "CourseAccessBatchCreate":
        self.matricules = [matricule.strip() for matricule in self.matricules]
        if any(not matricule for matricule in self.matricules):
            raise ValueError("Chaque matricule doit être renseigné.")
        if len(set(self.matricules)) != len(self.matricules):
            raise ValueError("La liste contient des matricules en double.")
        return self


class CourseDecision(ApiModel):
    decision: Literal["VALIDER", "REFUSER", "DEMANDER_MODIFICATIONS"]
    commentaire: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def valider_commentaire(self) -> "CourseDecision":
        self.commentaire = self.commentaire.strip() if self.commentaire else None
        if self.decision != "VALIDER" and not self.commentaire:
            raise ValueError("Un commentaire est obligatoire pour cette décision.")
        return self


class CourseRead(CourseCreate):
    id: str
    statut: str
    cree_le: datetime
    lecons: list["LessonRead"] = []


class LessonCreate(ApiModel):
    cours_id: str
    titre: str = Field(min_length=1, max_length=255)
    ordre: int = Field(gt=0)
    contenu_texte: str | None = None
    duree_estimee: int | None = Field(default=None, ge=0)


class LessonRead(LessonCreate):
    id: str
    statut: str


class QuizQuestion(ApiModel):
    enonce: str = Field(min_length=1)
    type_question: str = Field(min_length=1)
    propositions: list[str] = []
    reponse_correcte: str | list[str] | None = None
    points: int = Field(default=1, ge=1)


class QuizCreate(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    description: str | None = None
    cours_id: str | None = None
    module_id: str | None = None
    lecon_id: str | None = None
    questions: list[dict[str, Any]] = Field(min_length=1)
    niveau: str = "INTERMEDIAIRE"
    langue: str = "fr"
    duree_minutes: int | None = Field(default=None, ge=1)
    settings: dict[str, Any] = Field(default_factory=dict)


QuizGenerationQuestionType = Literal[
    "SINGLE_CHOICE",
    "MULTIPLE_CHOICE",
    "TRUE_FALSE",
    "FILL_IN_THE_BLANK",
    "SHORT_TEXT",
    "LONG_TEXT",
    "NUMERIC",
    "RATING",
    "NPS",
    "DATE",
    "DROPDOWN",
    "RANKING",
    "MATRIX",
]


class QuizGenerationRequest(ApiModel):
    cours_id: str = Field(min_length=1)
    module_id: str = Field(min_length=1)
    titre: str = Field(min_length=1, max_length=255)
    nombre_questions: int = Field(default=5, ge=1, le=10)
    difficulte: Literal["FACILE", "INTERMEDIAIRE", "DIFFICILE"] = "INTERMEDIAIRE"
    types_question: list[QuizGenerationQuestionType] = Field(min_length=1, max_length=13)
    langue: Literal["fr", "en", "es"] = "fr"


class QuizGenerationOption(ApiModel):
    label: str = Field(min_length=1, max_length=1000)
    correcte: bool = False


class QuizGenerationQuestion(ApiModel):
    type: QuizGenerationQuestionType
    titre: str = Field(min_length=1, max_length=5000)
    description: str = ""
    options: list[QuizGenerationOption] = Field(default_factory=list, max_length=20)
    lignes_matrice: list[str] = Field(default_factory=list, max_length=50)
    colonnes_matrice: list[str] = Field(default_factory=list, max_length=50)
    reponse_correcte: str = ""
    minimum: float | None = None
    maximum: float | None = None
    feedback_correct: str = ""
    feedback_incorrect: str = ""
    source_id: str = ""
    extrait_source: str = Field(default="", max_length=1000)


class QuizGenerationResult(ApiModel):
    questions: list[QuizGenerationQuestion]


class QuizGenerationDraft(ApiModel):
    settings: dict[str, Any]
    questions: list[AssessmentQuestion]

class QuizRead(QuizCreate):
    questions: list[dict[str, Any]]
    id: str
    statut: str
    date_publication_prevue: datetime | None = None
    date_fin_publication: datetime | None = None
    publie_le: datetime | None = None
    cree_par: str
    cree_le: datetime


class QuizAttemptRead(ApiModel):
    id: str
    quiz_id: str
    note_sur_20: float
    soumise_le: datetime


class QuizAttemptSessionRead(ApiModel):
    session_id: str
    demarree_le: datetime
    duree_minutes: int


class QuizAttemptFormFieldResultRead(ApiModel):
    id: str
    label: str
    reussie: bool
    points_obtenus: float
    points_possibles: float
    reponse: str = ""
    reponse_correcte: str = ""


class QuizAttemptQuestionResultRead(ApiModel):
    id: str
    reussie: bool
    feedback: str
    points_obtenus: float = 0
    points_possibles: float = 0
    champs_formulaire: list[QuizAttemptFormFieldResultRead] = Field(default_factory=list)


class QuizAttemptSubmissionRead(ApiModel):
    id: str
    quiz_id: str
    note_sur_20: float
    reponses: dict[str, Any]
    soumise_le: datetime
    resultats: list[QuizAttemptQuestionResultRead] = Field(default_factory=list)


class QuizTrackingQuestionRead(ApiModel):
    id: str
    enonce: str
    reussie: bool
    points_obtenus: float
    reponse: str
    reponse_correcte: str


class QuizTrackingParticipantRead(ApiModel):
    matricule: str
    nom_complet: str
    note_sur_20: float
    demarree_le: datetime | None = None
    soumise_le: datetime | None = None
    temps_utilise_secondes: int | None = None
    questions: list[QuizTrackingQuestionRead]


class CourseQuizTrackingRead(ApiModel):
    quiz_id: str
    titre: str
    nombre_questions: int
    nombre_apprenants: int
    participation: int
    en_attente: int
    note_min: float | None = None
    note_max: float | None = None
    note_moyenne: float | None = None
    cycle_publication_id: str | None = None
    numero_cycle: int | None = None
    cycle_publie_le: datetime | None = None
    cycle_depublie_le: datetime | None = None


class QuizPublicationCycleTrackingRead(ApiModel):
    id: str
    numero: int
    titre: str
    nombre_questions: int
    publie_le: datetime
    depublie_le: datetime | None = None
    historique_incomplet: bool
    nombre_apprenants: int
    participation: int
    en_attente: int
    note_min: float | None = None
    note_max: float | None = None
    note_moyenne: float | None = None
    settings: dict[str, float] = Field(default_factory=dict)


class QuizTrackingQuestionFailureParticipantRead(ApiModel):
    matricule: str
    nom_complet: str


class QuizTrackingQuestionFailureRead(ApiModel):
    id: str
    enonce: str
    echecs: int
    total_participants: int
    taux_echec: float
    apprenants_en_echec: list[QuizTrackingQuestionFailureParticipantRead] = Field(
        default_factory=list
    )


class CourseQuizTrackingParticipantsRead(ApiModel):
    participants: list[QuizTrackingParticipantRead]


class CourseQuizPendingParticipantRead(ApiModel):
    matricule: str
    nom_complet: str


class CourseQuizPendingParticipantsRead(ApiModel):
    participants: list[CourseQuizPendingParticipantRead]


class AssessmentOption(ApiModel):
    id: str = Field(min_length=1, max_length=100)
    label: str = Field(max_length=1000)
    score: float | None = None
    imageUrl: str | None = Field(default=None, max_length=500)


AssessmentQuestionType = Literal[
    "SINGLE_CHOICE",
    "SINGLE_CHOICE_COMMENT",
    "MULTIPLE_CHOICE",
    "MULTIPLE_CHOICE_COMMENT",
    "VISUAL_IDENTIFICATION",
    "FORM",
    "TRUE_FALSE",
    "YES_NO",
    "FIVE_RADIO",
    "GENDER",
    "FILL_IN_THE_BLANK",
    "SHORT_TEXT",
    "LONG_TEXT",
    "VERY_LONG_TEXT",
    "MULTIPLE_SHORT_TEXT",
    "NUMERIC",
    "MULTIPLE_NUMERIC",
    "FILE_UPLOAD",
    "RATING",
    "NPS",
    "DATE",
    "DATETIME",
    "DROPDOWN",
    "RANKING",
    "MATRIX",
    "MATRIX_5_RADIO",
    "MATRIX_10_RADIO",
    "MATRIX_INCREASE_NOCHANGE_DECREASE",
    "MATRIX_YES_NO_NA",
    "MATRIX_NUMBERS",
    "MATRIX_TEXTS",
    "MATRIX_DOUBLE_SCALE",
    "MATRIX_BY_COLUMN",
    "TEXT_DISPLAY",
    "LANGUAGE_CHANGE",
    "EQUATION",
]

AssessmentFormFieldType = Literal["TEXT", "TEXTAREA", "NUMBER", "DATE"]


class AssessmentFormField(ApiModel):
    id: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=500)
    type: AssessmentFormFieldType
    correctAnswer: str = Field(min_length=1, max_length=2000)


class SurveyConditionRule(ApiModel):
    source: str = Field(min_length=1, max_length=100)
    op: Literal[
        "==",
        "!=",
        ">",
        "<",
        ">=",
        "<=",
        "contains",
        "not_contains",
        "includes",
        "not_includes",
        "regex",
    ]
    value: str | float | bool


class SurveyConditionGroup(ApiModel):
    logic: Literal["AND", "OR"]
    rules: list[SurveyConditionRule | SurveyConditionGroup] = Field(min_length=1, max_length=50)


SurveyConditionGroup.model_rebuild()


class AssessmentQuestion(ApiModel):
    id: str = Field(min_length=1, max_length=100)
    type: AssessmentQuestionType
    title: str = Field(min_length=1, max_length=5000)
    description: str = ""
    required: bool = False
    allowOther: bool = False
    points: float = Field(default=0, ge=0)
    options: list[AssessmentOption] = Field(default_factory=list, max_length=100)
    imageUrl: str | None = Field(default=None, max_length=500)
    formFields: list[AssessmentFormField] = Field(default_factory=list, max_length=50)
    matrixRows: list[AssessmentOption] = Field(default_factory=list, max_length=100)
    matrixColumns: list[AssessmentOption] = Field(default_factory=list, max_length=50)
    subQuestions: list[AssessmentOption] = Field(default_factory=list, max_length=50)
    correctMatrix: dict[str, str] = Field(default_factory=dict)
    correctOptionIds: list[str] = Field(default_factory=list)
    correctAnswer: str = ""
    feedbackCorrect: str = ""
    feedbackIncorrect: str = ""
    minimum: float | None = None
    maximum: float | None = None
    fileTypes: list[str] = Field(default_factory=list, max_length=20)
    maxFileSizeMb: int | None = Field(default=None, ge=1, le=100)
    formula: str = Field(default="", max_length=2000)
    showIfQuestionId: str = ""
    showIfValue: str = ""
    visibleIf: SurveyConditionGroup | None = None
    source: "AssessmentQuestionSource | None" = None


class AssessmentQuestionSource(ApiModel):
    moduleId: str
    moduleTitle: str
    lessonTitle: str | None = None
    page: int | None = None
    sourceType: str
    sourceTitle: str
    excerpt: str = ""


class AssessmentDraftCreate(ApiModel):
    schemaVersion: Literal["1.0"]
    standard: Literal["LUMIMIND_ASSESSMENT_V1"]
    kind: Literal["QUIZ", "SURVEY"]
    settings: dict[str, Any]
    questions: list[AssessmentQuestion] = Field(min_length=1, max_length=200)


class AssessmentDraftUpdate(AssessmentDraftCreate):
    questions: list[AssessmentQuestion] = Field(max_length=200)


class AssessmentRead(ApiModel):
    id: str
    cours_id: str | None = None
    schemaVersion: Literal["1.0"]
    standard: Literal["LUMIMIND_ASSESSMENT_V1"]
    kind: Literal["QUIZ", "SURVEY"]
    settings: dict[str, Any]
    questions: list[dict[str, Any]]
    statut: str
    date_publication_prevue: datetime | None = None
    publie_le: datetime | None = None
    cree_par: str
    cree_le: datetime
    mis_a_jour_le: datetime | None = None
    commentaire_correction: str | None = None


class SurveyGroupDraft(ApiModel):
    id: str = Field(min_length=1, max_length=100)
    titre: str = Field(min_length=1, max_length=255)
    description: str = Field(default="", max_length=10000)
    ordre: int = Field(ge=0)
    questions: list[AssessmentQuestion] = Field(default_factory=list, max_length=200)
    visibleIf: SurveyConditionGroup | None = None


class SurveyDraftCreate(ApiModel):
    schemaVersion: Literal["1.0"]
    standard: Literal["LUMIMIND_ASSESSMENT_V1"]
    kind: Literal["SURVEY"]
    settings: dict[str, Any]
    questions: list[AssessmentQuestion] = Field(default_factory=list, max_length=200)
    groups: list[SurveyGroupDraft] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def valider_structure(self) -> SurveyDraftCreate:
        if not self.groups and not self.questions:
            raise ValueError("Un sondage doit contenir au moins une question.")
        return self


class SurveyGroupCreate(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    description: str = Field(default="", max_length=10000)

    @model_validator(mode="after")
    def valider_titre(self) -> SurveyGroupCreate:
        self.titre = self.titre.strip()
        if not self.titre:
            raise ValueError("Le titre de la section est obligatoire.")
        return self


class SurveyGroupUpdate(SurveyGroupCreate):
    pass


class SurveyGroupOrderUpdate(ApiModel):
    group_ids: list[str] = Field(min_length=1, max_length=100)


class SurveyQuestionOrderUpdate(ApiModel):
    question_ids: list[str] = Field(min_length=1, max_length=200)


class SurveyGroupRead(ApiModel):
    id: str
    titre: str
    description: str
    ordre: int
    questions: list[dict[str, Any]]
    visibleIf: SurveyConditionGroup | None = None


class SurveyRead(AssessmentRead):
    groups: list[SurveyGroupRead] = Field(default_factory=list)


class SurveyCorrectionRequest(ApiModel):
    commentaire: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="after")
    def valider_commentaire(self) -> SurveyCorrectionRequest:
        self.commentaire = self.commentaire.strip()
        if not self.commentaire:
            raise ValueError("Le commentaire de correction est obligatoire.")
        return self


class SurveyResponseSubmission(ApiModel):
    answers: dict[str, Any] = Field(max_length=1000)
    startedAt: datetime | None = None


class PublicationScheduleUpdate(ApiModel):
    date_publication_prevue: datetime | None = None


class QuizPublicationScheduleUpdate(PublicationScheduleUpdate):
    date_fin_publication: datetime | None = None
    assignedUserIds: list[str] = Field(default_factory=list)
    assignedGroupIds: list[str] = Field(default_factory=list)
    allUsers: bool = False
    excludedUserIds: list[str] = Field(default_factory=list)


class SurveyPublicationScheduleUpdate(PublicationScheduleUpdate):
    date_fin_publication: datetime | None = None
    assignedUserIds: list[str] = Field(default_factory=list)
    assignedGroupIds: list[str] = Field(default_factory=list)
    allUsers: bool = False
    excludedUserIds: list[str] = Field(default_factory=list)
    welcomeMessage: str | None = None
    completionMessage: str | None = None
    responseMode: Literal["ANONYMOUS", "IDENTIFIED"] | None = None
    allowSurveyEditingAfterPublication: bool | None = None


class SurveyMessagesUpdate(ApiModel):
    welcomeMessage: str = Field(default="", max_length=100000)
    completionMessage: str = Field(default="", max_length=100000)


class EvaluationTestCreate(ApiModel):
    titre: str = Field(min_length=1, max_length=255)
    description: str = ""
    type_test: Literal["COGNITIF", "EMBAUCHE"]
    duree_minutes: int | None = Field(default=None, ge=1, le=600)
    processus_id: str = Field(min_length=1, max_length=100)
    ligne_id: str | None = Field(default=None, min_length=1, max_length=100)
    plan_id: str | None = Field(default=None, min_length=1, max_length=100)
    fonction_id: str | None = Field(default=None, min_length=1, max_length=100)
    questions: list[AssessmentQuestion] = Field(min_length=1, max_length=200)


class EvaluationTestRead(ApiModel):
    id: str
    titre: str
    description: str | None = None
    type_test: Literal["COGNITIF", "EMBAUCHE"]
    duree_minutes: int | None = None
    processus_id: str
    processus_label: str
    ligne_id: str | None = None
    ligne_label: str | None = None
    plan_id: str | None = None
    plan_label: str | None = None
    fonction_id: str | None = None
    fonction_label: str | None = None
    questions: list[dict[str, Any]]
    statut: str
    date_publication_prevue: datetime | None = None
    publie_le: datetime | None = None
    cree_par: str
    cree_le: datetime


class ValidationCreate(ApiModel):
    cours_id: str
    niveau: int = Field(ge=1, le=2)
    statut: str
    commentaire: str | None = None
    valide_par: str | None = None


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

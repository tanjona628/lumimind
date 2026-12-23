from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base


def uuid_value() -> str:
    return str(uuid.uuid4())


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base, TimestampMixin):
    __tablename__ = "utilisateurs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    keycloak_subject: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    nom: Mapped[str] = mapped_column(String(150), nullable=False)
    prenom: Mapped[str | None] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    matricule: Mapped[str | None] = mapped_column(String(100))
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    roles: Mapped[list[UserRole]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    users: Mapped[list[UserRole]] = relationship(back_populates="role")


class UserRole(Base):
    __tablename__ = "utilisateur_roles"
    user_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"), primary_key=True)
    user: Mapped[User] = relationship(back_populates="roles")
    role: Mapped[Role] = relationship(back_populates="users")


class UserRoleAssignment(Base, TimestampMixin):
    __tablename__ = "utilisateur_roles_plpf"
    __table_args__ = (
        CheckConstraint(
            "role_code IN ('admin', 'manager', 'reclamation_responsable')",
            name="ck_utilisateur_roles_plpf_role",
        ),
        CheckConstraint(
            "(role_code = 'admin' AND processus_id IS NULL AND ligne_id IS NULL "
            "AND plan_id IS NULL AND fonction_id IS NULL) OR "
            "(role_code = 'manager' AND processus_id IS NOT NULL) OR "
            "(role_code = 'reclamation_responsable' AND processus_id IS NOT NULL "
            "AND ligne_id IS NULL AND plan_id IS NULL AND fonction_id IS NULL)",
            name="ck_utilisateur_roles_plpf_scope",
        ),
        Index("ix_utilisateur_roles_plpf_matricule_role", "matricule", "role_code"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    matricule: Mapped[str] = mapped_column(String(100), nullable=False)
    role_code: Mapped[str] = mapped_column(String(30), nullable=False)
    processus_id: Mapped[str | None] = mapped_column(ForeignKey("processus.id", ondelete="RESTRICT"))
    ligne_id: Mapped[str | None] = mapped_column(ForeignKey("lignes_production.id", ondelete="RESTRICT"))
    plan_id: Mapped[str | None] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"))
    fonction_id: Mapped[str | None] = mapped_column(ForeignKey("fonctions.id", ondelete="RESTRICT"))
    affecte_par_id: Mapped[str | None] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="SET NULL")
    )


class ManagerProfile(Base):
    __tablename__ = "profils_manager"
    user_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True)
    departement_interne: Mapped[str | None] = mapped_column(String(150))


class LearnerProfile(Base):
    __tablename__ = "profils_apprenant"
    user_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), primary_key=True)
    service: Mapped[str | None] = mapped_column(String(150))
    poste: Mapped[str | None] = mapped_column(String(150))


class Processus(Base):
    __tablename__ = "processus"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class LigneProduction(Base):
    __tablename__ = "lignes_production"
    __table_args__ = (UniqueConstraint("processus_id", "code"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    processus_id: Mapped[str] = mapped_column(ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False)
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Plan(Base):
    __tablename__ = "plans"
    __table_args__ = (UniqueConstraint("ligne_id", "code"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    ligne_id: Mapped[str] = mapped_column(ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=False)
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Fonction(Base):
    __tablename__ = "fonctions"
    __table_args__ = (UniqueConstraint("plan_id", "code"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    plan_id: Mapped[str] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False)
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Course(Base):
    __tablename__ = "cours"
    __table_args__ = (CheckConstraint("statut IN ('BROUILLON','SOUMIS_N1','MODIFICATION_DEMANDEE','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PLANIFIE','PUBLIE','ARCHIVE')", name="ck_cours_statut"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    objectifs: Mapped[str | None] = mapped_column(Text)
    public_cible: Mapped[str | None] = mapped_column(Text)
    niveau: Mapped[str | None] = mapped_column(String(50))
    ton: Mapped[str | None] = mapped_column(String(50))
    pdf_url: Mapped[str | None] = mapped_column(Text)
    source_modules: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    processus_id: Mapped[str] = mapped_column(ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False)
    ligne_id: Mapped[str | None] = mapped_column(ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=True)
    plan_id: Mapped[str | None] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"), nullable=True)
    fonction_id: Mapped[str | None] = mapped_column(ForeignKey("fonctions.id", ondelete="RESTRICT"), nullable=True)
    assignation_id: Mapped[str | None] = mapped_column(String(255))
    assignation_matricule: Mapped[str | None] = mapped_column(String(100))
    assignation_nom: Mapped[str | None] = mapped_column(String(255))
    assignation_utilisateur_ids: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    assignation_groupe_ids: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    assigner_tous_utilisateurs: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    assignation_exclue_ids: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    administrateur_delegue_id: Mapped[str | None] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="SET NULL")
    )
    numero_version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    statut: Mapped[str] = mapped_column(String(40), default="BROUILLON", nullable=False)
    date_publication_prevue: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin_acces: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duree_quiz_minutes: Mapped[int | None] = mapped_column(Integer)
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    publie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lecons: Mapped[list[Lesson]] = relationship(back_populates="course", cascade="all, delete-orphan")
    modules: Mapped[list[CourseModule]] = relationship(
        back_populates="course", cascade="all, delete-orphan", order_by="CourseModule.ordre"
    )
    documents: Mapped[list[CourseLocalDocument]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
        order_by="CourseLocalDocument.ordre",
    )
    assignations: Mapped[list[CourseAssignment]] = relationship(
        back_populates="course", cascade="all, delete-orphan", order_by="CourseAssignment.nom"
    )
    validations: Mapped[list[CourseValidation]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
        order_by="CourseValidation.date_action",
    )
    autorisations: Mapped[list[CourseAccess]] = relationship(
        back_populates="course",
        cascade="all, delete-orphan",
    )

    @property
    def assignation_ids(self) -> list[str]:
        return [assignation.utilisateur_id for assignation in self.assignations]

    @property
    def commentaire_correction(self) -> str | None:
        if self.statut != "MODIFICATION_DEMANDEE":
            return None
        return next(
            (
                validation.commentaire
                for validation in reversed(self.validations)
                if validation.statut == "CORRECTION_REQUISE"
            ),
            None,
        )


class CourseConsultation(Base):
    __tablename__ = "cours_consultations"
    __table_args__ = (
        UniqueConstraint("cours_id", "utilisateur_id"),
        Index("ix_cours_consultations_cours_id", "cours_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    consulte_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CourseAssignment(Base):
    __tablename__ = "cours_assignations"
    __table_args__ = (Index("ix_cours_assignations_utilisateur_id", "utilisateur_id"),)

    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"), primary_key=True
    )
    utilisateur_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    matricule: Mapped[str | None] = mapped_column(String(100))
    nom: Mapped[str] = mapped_column(String(255), nullable=False)
    course: Mapped[Course] = relationship(back_populates="assignations")


class CourseLocalDocument(Base):
    __tablename__ = "documents_cours_locaux"
    __table_args__ = (
        UniqueConstraint("cours_id", "ordre"),
        CheckConstraint("ordre > 0"),
        CheckConstraint("format IN ('pdf','docx','pptx','xlsx')"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    nom: Mapped[str] = mapped_column(String(255), nullable=False)
    format: Mapped[str] = mapped_column(String(10), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    source_modules: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    course: Mapped[Course] = relationship(back_populates="documents")


class CourseModule(Base):
    __tablename__ = "modules_cours"
    __table_args__ = (UniqueConstraint("cours_id", "ordre"), CheckConstraint("ordre > 0"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    page_pdf: Mapped[int | None] = mapped_column(Integer)
    page_pdf_fin: Mapped[int | None] = mapped_column(Integer)
    contenu_texte: Mapped[str | None] = mapped_column(Text)
    date_ouverture: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    course: Mapped[Course] = relationship(back_populates="modules")
    lecons: Mapped[list[Lesson]] = relationship(
        back_populates="module",
        cascade="all, delete-orphan",
        order_by="Lesson.ordre",
        foreign_keys="Lesson.module_id",
    )
    quizs: Mapped[list[Quiz]] = relationship(back_populates="module")


class Lesson(Base):
    __tablename__ = "lecons"
    __table_args__ = (
        Index(
            "uq_lecons_module_ordre",
            "module_id",
            "ordre",
            unique=True,
            postgresql_where=text("module_id IS NOT NULL AND parent_id IS NULL"),
            sqlite_where=text("module_id IS NOT NULL AND parent_id IS NULL"),
        ),
        Index(
            "uq_lecons_parent_ordre",
            "parent_id",
            "ordre",
            unique=True,
            postgresql_where=text("parent_id IS NOT NULL"),
            sqlite_where=text("parent_id IS NOT NULL"),
        ),
        CheckConstraint("ordre > 0"),
        Index(
            "uq_lecons_legacy_cours_ordre",
            "cours_id",
            "ordre",
            unique=True,
            postgresql_where=text("module_id IS NULL"),
            sqlite_where=text("module_id IS NULL"),
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False)
    module_id: Mapped[str | None] = mapped_column(ForeignKey("modules_cours.id", ondelete="CASCADE"))
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("lecons.id", ondelete="CASCADE"))
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    page_pdf: Mapped[int | None] = mapped_column(Integer)
    page_pdf_fin: Mapped[int | None] = mapped_column(Integer)
    contenu_texte: Mapped[str | None] = mapped_column(Text)
    duree_estimee: Mapped[int | None] = mapped_column(Integer)
    statut: Mapped[str] = mapped_column(String(40), default="BROUILLON", nullable=False)
    course: Mapped[Course] = relationship(back_populates="lecons")
    module: Mapped[CourseModule | None] = relationship(
        back_populates="lecons", foreign_keys=[module_id]
    )
    parent: Mapped[Lesson | None] = relationship(
        back_populates="sous_chapitres", remote_side="Lesson.id", foreign_keys=[parent_id]
    )
    sous_chapitres: Mapped[list[Lesson]] = relationship(
        back_populates="parent",
        cascade="all, delete-orphan",
        order_by="Lesson.ordre",
        foreign_keys=[parent_id],
    )


class CourseGeneration(Base):
    __tablename__ = "generations_ia"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False)
    demande: Mapped[str] = mapped_column(Text, nullable=False)
    resultat: Mapped[str | None] = mapped_column(Text)
    statut: Mapped[str] = mapped_column(String(30), default="EN_COURS", nullable=False)
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CourseValidation(Base):
    __tablename__ = "validations_cours"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False)
    niveau: Mapped[int] = mapped_column(Integer, nullable=False)
    statut: Mapped[str] = mapped_column(String(30), nullable=False)
    commentaire: Mapped[str | None] = mapped_column(Text)
    valide_par: Mapped[str | None] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"))
    matricule_validateur: Mapped[str | None] = mapped_column(String(100))
    documents_associes: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    contenu_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    date_action: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    course: Mapped[Course] = relationship(back_populates="validations")


class CourseAccess(Base):
    __tablename__ = "cours_utilisateurs_autorises"
    __table_args__ = (UniqueConstraint("cours_id", "utilisateur_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"), nullable=False)
    utilisateur_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False)
    course: Mapped[Course] = relationship(back_populates="autorisations")
    user: Mapped[User] = relationship()


class CourseVersion(Base):
    __tablename__ = "versions_cours"
    __table_args__ = (
        UniqueConstraint("cours_id", "numero_version", name="uq_versions_cours_numero"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False)
    numero_version: Mapped[int] = mapped_column(Integer, nullable=False)
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    soumis_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    soumis_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    thematique: Mapped[str | None] = mapped_column(String(150))
    mots_cles: Mapped[str | None] = mapped_column(Text)
    statut: Mapped[str] = mapped_column(String(30), default="ACTIF", nullable=False)
    processus_id: Mapped[str] = mapped_column(ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False)
    ligne_id: Mapped[str | None] = mapped_column(ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=True)
    plan_id: Mapped[str | None] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"), nullable=True)
    fonction_id: Mapped[str | None] = mapped_column(ForeignKey("fonctions.id", ondelete="RESTRICT"), nullable=True)
    version_courante_id: Mapped[str | None] = mapped_column(ForeignKey("versions_documents.id", ondelete="RESTRICT"))
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    versions: Mapped[list[DocumentVersion]] = relationship(foreign_keys="DocumentVersion.document_id", back_populates="document", cascade="all, delete-orphan")


class DocumentVersion(Base):
    __tablename__ = "versions_documents"
    __table_args__ = (UniqueConstraint("document_id", "numero_version"), UniqueConstraint("document_id", "hash_sha256"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False)
    numero_version: Mapped[int] = mapped_column(Integer, nullable=False)
    nom_fichier: Mapped[str] = mapped_column(String(255), nullable=False)
    chemin_stockage: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(150), nullable=False)
    taille_octets: Mapped[int] = mapped_column(Integer, nullable=False)
    hash_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    commentaire: Mapped[str | None] = mapped_column(Text)
    depose_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    date_upload: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    document: Mapped[Document] = relationship(foreign_keys=[document_id], back_populates="versions")


class DocumentHistory(Base):
    __tablename__ = "historique_documents"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    document_id: Mapped[str | None] = mapped_column(ForeignKey("documents.id", ondelete="RESTRICT"))
    version_id: Mapped[str | None] = mapped_column(ForeignKey("versions_documents.id", ondelete="RESTRICT"))
    utilisateur_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    ip_adresse: Mapped[str | None] = mapped_column(String(45))
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    date_action: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CourseDocument(Base):
    __tablename__ = "sources_cours"
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), primary_key=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="RESTRICT"), primary_key=True)
    version_id: Mapped[str] = mapped_column(ForeignKey("versions_documents.id", ondelete="RESTRICT"), primary_key=True)
    usage: Mapped[str] = mapped_column(String(50), default="SOURCE_IA", nullable=False)
    lie_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    lie_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class LessonDocument(Base):
    __tablename__ = "sources_lecons"
    lecon_id: Mapped[str] = mapped_column(ForeignKey("lecons.id", ondelete="RESTRICT"), primary_key=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="RESTRICT"), primary_key=True)
    version_id: Mapped[str] = mapped_column(ForeignKey("versions_documents.id", ondelete="RESTRICT"), primary_key=True)
    usage: Mapped[str] = mapped_column(String(50), default="RESSOURCE", nullable=False)
    lie_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    lie_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TrainingSession(Base):
    __tablename__ = "sessions_formation"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False)
    titre_annonce: Mapped[str] = mapped_column(String(255), nullable=False)
    date_debut: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    statut: Mapped[str] = mapped_column(String(30), default="BROUILLON", nullable=False)


class Enrollment(Base):
    __tablename__ = "inscriptions"
    __table_args__ = (UniqueConstraint("session_id", "apprenant_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions_formation.id", ondelete="RESTRICT"), nullable=False)
    apprenant_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    statut: Mapped[str] = mapped_column(String(30), default="INSCRIT", nullable=False)
    date_inscription: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Progression(Base):
    __tablename__ = "progressions"
    __table_args__ = (UniqueConstraint("inscription_id", "lecon_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    inscription_id: Mapped[str] = mapped_column(ForeignKey("inscriptions.id", ondelete="RESTRICT"), nullable=False)
    lecon_id: Mapped[str] = mapped_column(ForeignKey("lecons.id", ondelete="RESTRICT"), nullable=False)
    statut: Mapped[str] = mapped_column(String(30), default="A_FAIRE", nullable=False)
    date_debut: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    temps_passe_secondes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (UniqueConstraint("lecon_id", "ordre"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    lecon_id: Mapped[str] = mapped_column(ForeignKey("lecons.id", ondelete="RESTRICT"), nullable=False)
    enonce: Mapped[str] = mapped_column(Text, nullable=False)
    type_question: Mapped[str] = mapped_column(String(40), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)


class Quiz(Base):
    __tablename__ = "quiz"
    __table_args__ = (
        CheckConstraint(
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','PLANIFIE','PUBLIE','ARCHIVE')",
            name="ck_quiz_statut",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    cours_id: Mapped[str | None] = mapped_column(ForeignKey("cours.id", ondelete="CASCADE"))
    module_id: Mapped[str | None] = mapped_column(ForeignKey("modules_cours.id", ondelete="RESTRICT"))
    lecon_id: Mapped[str | None] = mapped_column(ForeignKey("lecons.id", ondelete="RESTRICT"))
    document_id: Mapped[str | None] = mapped_column(ForeignKey("documents.id", ondelete="RESTRICT"))
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    niveau: Mapped[str] = mapped_column(String(30), default="INTERMEDIAIRE", nullable=False)
    langue: Mapped[str] = mapped_column(String(10), default="fr", nullable=False)
    duree_minutes: Mapped[int | None] = mapped_column(Integer)
    statut: Mapped[str] = mapped_column(String(20), default="BROUILLON", nullable=False)
    date_publication_prevue: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin_publication: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    publie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    module: Mapped[CourseModule | None] = relationship(back_populates="quizs")
    assignations: Mapped[list[QuizAssignment]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan"
    )
    tentatives: Mapped[list[QuizAttempt]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan"
    )
    cycles_publication: Mapped[list[QuizPublicationCycle]] = relationship(
        back_populates="quiz",
        cascade="all, delete-orphan",
        order_by="QuizPublicationCycle.numero",
    )


class QuizAssignment(Base):
    __tablename__ = "quiz_assignations"
    __table_args__ = (UniqueConstraint("quiz_id", "utilisateur_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    quiz_id: Mapped[str] = mapped_column(ForeignKey("quiz.id", ondelete="CASCADE"), nullable=False)
    utilisateur_id: Mapped[str] = mapped_column(String(255), nullable=False)
    matricule: Mapped[str | None] = mapped_column(String(100))
    nom: Mapped[str] = mapped_column(String(255), nullable=False)
    quiz: Mapped[Quiz] = relationship(back_populates="assignations")


class QuizPublicationCycle(Base):
    __tablename__ = "quiz_cycles_publication"
    __table_args__ = (
        UniqueConstraint("quiz_id", "numero", name="uq_quiz_cycle_publication_numero"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    quiz_id: Mapped[str] = mapped_column(ForeignKey("quiz.id", ondelete="CASCADE"), nullable=False)
    numero: Mapped[int] = mapped_column(Integer, nullable=False)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    publie_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    depublie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    historique_incomplet: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    quiz: Mapped[Quiz] = relationship(back_populates="cycles_publication")
    assignations: Mapped[list[QuizPublicationCycleAssignment]] = relationship(
        back_populates="cycle",
        cascade="all, delete-orphan",
        order_by="QuizPublicationCycleAssignment.nom",
    )
    tentatives: Mapped[list[QuizAttempt]] = relationship(back_populates="cycle_publication")
    sessions: Mapped[list[QuizAttemptSession]] = relationship(
        back_populates="cycle_publication"
    )


class QuizPublicationCycleAssignment(Base):
    __tablename__ = "quiz_cycles_publication_assignations"
    __table_args__ = (
        UniqueConstraint(
            "cycle_publication_id",
            "utilisateur_id",
            name="uq_quiz_cycle_publication_assignation_utilisateur",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cycle_publication_id: Mapped[str] = mapped_column(
        ForeignKey("quiz_cycles_publication.id", ondelete="CASCADE"),
        nullable=False,
    )
    utilisateur_id: Mapped[str] = mapped_column(String(255), nullable=False)
    matricule: Mapped[str | None] = mapped_column(String(100))
    nom: Mapped[str] = mapped_column(String(255), nullable=False)
    cycle: Mapped[QuizPublicationCycle] = relationship(back_populates="assignations")


class QuizAttempt(Base):
    __tablename__ = "quiz_tentatives"
    __table_args__ = (
        Index("ix_quiz_tentatives_quiz_utilisateur", "quiz_id", "utilisateur_id"),
        Index("ix_quiz_tentatives_cycle_publication", "cycle_publication_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    quiz_id: Mapped[str] = mapped_column(ForeignKey("quiz.id", ondelete="CASCADE"), nullable=False)
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    cycle_publication_id: Mapped[str | None] = mapped_column(
        ForeignKey("quiz_cycles_publication.id", ondelete="SET NULL")
    )
    reponses: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    note_sur_20: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False)
    soumise_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    quiz: Mapped[Quiz] = relationship(back_populates="tentatives")
    cycle_publication: Mapped[QuizPublicationCycle | None] = relationship(
        back_populates="tentatives"
    )


class QuizAttemptSession(Base):
    __tablename__ = "quiz_tentatives_sessions"
    __table_args__ = (
        Index("ix_quiz_tentatives_sessions_quiz_user", "quiz_id", "utilisateur_id"),
        Index(
            "ix_quiz_tentatives_sessions_cycle_publication",
            "cycle_publication_id",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    quiz_id: Mapped[str] = mapped_column(ForeignKey("quiz.id", ondelete="CASCADE"), nullable=False)
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    cycle_publication_id: Mapped[str | None] = mapped_column(
        ForeignKey("quiz_cycles_publication.id", ondelete="SET NULL")
    )
    demarree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    soumise_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cycle_publication: Mapped[QuizPublicationCycle | None] = relationship(
        back_populates="sessions"
    )


class Survey(Base):
    __tablename__ = "sondages"
    __table_args__ = (
        CheckConstraint("statut IN ('BROUILLON','SOUMIS_N1','CORRECTION_REQUISE','VALIDE_N1','PLANIFIE','PUBLIE','ARCHIVE')", name="ck_sondages_statut"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="BROUILLON", nullable=False)
    commentaire_correction: Mapped[str | None] = mapped_column(Text)
    date_publication_prevue: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    publie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    mis_a_jour_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    groups: Mapped[list[SurveyGroup]] = relationship(
        back_populates="survey",
        cascade="all, delete-orphan",
        order_by="SurveyGroup.ordre",
    )


class SurveyGroup(Base):
    __tablename__ = "sondage_groupes"
    __table_args__ = (
        UniqueConstraint("sondage_id", "ordre", name="uq_sondage_groupes_ordre"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    sondage_id: Mapped[str] = mapped_column(ForeignKey("sondages.id", ondelete="CASCADE"), nullable=False)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    visible_if: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    survey: Mapped[Survey] = relationship(back_populates="groups")
    questions: Mapped[list[SurveyQuestion]] = relationship(
        back_populates="group",
        cascade="all, delete-orphan",
        order_by="SurveyQuestion.ordre",
    )


class SurveyQuestion(Base):
    __tablename__ = "sondage_questions"
    __table_args__ = (
        UniqueConstraint("groupe_id", "question_id", name="uq_sondage_questions_id_groupe"),
        UniqueConstraint("groupe_id", "ordre", name="uq_sondage_questions_ordre"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    groupe_id: Mapped[str] = mapped_column(ForeignKey("sondage_groupes.id", ondelete="CASCADE"), nullable=False)
    question_id: Mapped[str] = mapped_column(String(100), nullable=False)
    contenu: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    group: Mapped[SurveyGroup] = relationship(back_populates="questions")


class SurveyResponse(Base):
    __tablename__ = "sondage_reponses"
    __table_args__ = (Index("ix_sondage_reponses_sondage", "sondage_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    sondage_id: Mapped[str] = mapped_column(
        ForeignKey("sondages.id", ondelete="CASCADE"), nullable=False
    )
    utilisateur_id: Mapped[str | None] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="SET NULL")
    )
    reponses: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    date_lancement: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    adresse_ip: Mapped[str | None] = mapped_column(String(45))
    soumise_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SurveyCompletion(Base):
    __tablename__ = "sondage_completions"
    __table_args__ = (
        UniqueConstraint(
            "sondage_id",
            "utilisateur_id",
            name="uq_sondage_completions_sondage_utilisateur",
        ),
        Index("ix_sondage_completions_sondage", "sondage_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    sondage_id: Mapped[str] = mapped_column(
        ForeignKey("sondages.id", ondelete="CASCADE"), nullable=False
    )
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    completed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class EvaluationTest(Base):
    __tablename__ = "tests_evaluation"
    __table_args__ = (
        CheckConstraint("type_test IN ('COGNITIF','EMBAUCHE')", name="ck_tests_evaluation_type"),
        CheckConstraint("statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','PLANIFIE','PUBLIE')", name="ck_tests_evaluation_statut"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    type_test: Mapped[str] = mapped_column(String(30), nullable=False)
    duree_minutes: Mapped[int | None] = mapped_column(Integer)
    processus_id: Mapped[str] = mapped_column(ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False)
    ligne_id: Mapped[str | None] = mapped_column(ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=True)
    plan_id: Mapped[str | None] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"), nullable=True)
    fonction_id: Mapped[str | None] = mapped_column(ForeignKey("fonctions.id", ondelete="RESTRICT"), nullable=True)
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="BROUILLON", nullable=False)
    date_publication_prevue: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    publie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cree_par: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class AnswerChoice(Base):
    __tablename__ = "choix_reponses"
    __table_args__ = (UniqueConstraint("question_id", "ordre"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False)
    texte_choix: Mapped[str] = mapped_column(Text, nullable=False)
    est_correcte: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)


class EvaluationAttempt(Base):
    __tablename__ = "evaluations_tentatives"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    inscription_id: Mapped[str] = mapped_column(ForeignKey("inscriptions.id", ondelete="RESTRICT"), nullable=False)
    date_passage: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    note_obtenue: Mapped[float | None] = mapped_column(Numeric(5, 2))
    statut_reussite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class AttemptAnswer(Base):
    __tablename__ = "reponses_tentatives"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    tentative_id: Mapped[str] = mapped_column(ForeignKey("evaluations_tentatives.id", ondelete="RESTRICT"), nullable=False)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False)
    choix_id: Mapped[str | None] = mapped_column(ForeignKey("choix_reponses.id", ondelete="RESTRICT"))
    texte_reponse_libre: Mapped[str | None] = mapped_column(Text)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    utilisateur_id: Mapped[str] = mapped_column(ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str | None] = mapped_column(String(60))
    message: Mapped[str] = mapped_column(Text, nullable=False)
    lu: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    date_envoi: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Reclamation(Base):
    __tablename__ = "reclamations"
    __table_args__ = (
        CheckConstraint(
            "statut IN ('NOUVELLE','EN_COURS','RESOLUE','REJETEE')",
            name="ck_reclamations_statut",
        ),
        Index("ix_reclamations_processus_statut", "processus_id", "statut"),
        Index("ix_reclamations_utilisateur", "utilisateur_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str | None] = mapped_column(
        ForeignKey("cours.id", ondelete="CASCADE"), nullable=True
    )
    processus_id: Mapped[str] = mapped_column(
        ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False
    )
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    type_reclamation: Mapped[str] = mapped_column(String(80), nullable=False)
    titre: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="NOUVELLE", nullable=False)
    reponse: Mapped[str | None] = mapped_column(Text)
    responsable_matricule: Mapped[str | None] = mapped_column(String(100), nullable=True)
    traite_par_id: Mapped[str | None] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="SET NULL")
    )
    cree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    modifie_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
)
    cours: Mapped[Course | None] = relationship()
    processus: Mapped[Processus] = relationship()
    utilisateur: Mapped[User] = relationship(foreign_keys=[utilisateur_id])


class TypeReclamation(Base):
    __tablename__ = "types_reclamation"
    __table_args__ = (
        UniqueConstraint("libelle", name="uq_types_reclamation_libelle"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    libelle: Mapped[str] = mapped_column(String(80), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    cree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

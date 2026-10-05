from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base
from app.models.base_model import uuid_value


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    thematique: Mapped[str | None] = mapped_column(String(150))
    mots_cles: Mapped[str | None] = mapped_column(Text)
    statut: Mapped[str] = mapped_column(String(30), default="ACTIF", nullable=False)
    processus_id: Mapped[str] = mapped_column(
        ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False
    )
    ligne_id: Mapped[str] = mapped_column(
        ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=False
    )
    plan_id: Mapped[str] = mapped_column(
        ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False
    )
    fonction_id: Mapped[str] = mapped_column(
        ForeignKey("fonctions.id", ondelete="RESTRICT"), nullable=False
    )
    version_courante_id: Mapped[str | None] = mapped_column(
        ForeignKey("versions_documents.id", ondelete="RESTRICT")
    )
    cree_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    cree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    versions: Mapped[list[DocumentVersion]] = relationship(
        foreign_keys="DocumentVersion.document_id",
        back_populates="document",
        cascade="all, delete-orphan",
    )


class DocumentVersion(Base):
    __tablename__ = "versions_documents"
    __table_args__ = (
        UniqueConstraint("document_id", "numero_version"),
        UniqueConstraint("document_id", "hash_sha256"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    document_id: Mapped[str] = mapped_column(
        ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False
    )
    numero_version: Mapped[int] = mapped_column(Integer, nullable=False)
    nom_fichier: Mapped[str] = mapped_column(String(255), nullable=False)
    chemin_stockage: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(150), nullable=False)
    taille_octets: Mapped[int] = mapped_column(Integer, nullable=False)
    hash_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    commentaire: Mapped[str | None] = mapped_column(Text)
    depose_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    date_upload: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    document: Mapped[Document] = relationship(
        foreign_keys=[document_id], back_populates="versions"
    )


class DocumentHistory(Base):
    __tablename__ = "historique_documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    document_id: Mapped[str | None] = mapped_column(
        ForeignKey("documents.id", ondelete="RESTRICT")
    )
    version_id: Mapped[str | None] = mapped_column(
        ForeignKey("versions_documents.id", ondelete="RESTRICT")
    )
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    ip_adresse: Mapped[str | None] = mapped_column(String(45))
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    date_action: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CourseDocument(Base):
    __tablename__ = "sources_cours"

    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="RESTRICT"), primary_key=True
    )
    document_id: Mapped[str] = mapped_column(
        ForeignKey("documents.id", ondelete="RESTRICT"), primary_key=True
    )
    version_id: Mapped[str] = mapped_column(
        ForeignKey("versions_documents.id", ondelete="RESTRICT"), primary_key=True
    )
    usage: Mapped[str] = mapped_column(String(50), default="SOURCE_IA", nullable=False)
    lie_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    lie_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class LessonDocument(Base):
    __tablename__ = "sources_lecons"

    lecon_id: Mapped[str] = mapped_column(
        ForeignKey("lecons.id", ondelete="RESTRICT"), primary_key=True
    )
    document_id: Mapped[str] = mapped_column(
        ForeignKey("documents.id", ondelete="RESTRICT"), primary_key=True
    )
    version_id: Mapped[str] = mapped_column(
        ForeignKey("versions_documents.id", ondelete="RESTRICT"), primary_key=True
    )
    usage: Mapped[str] = mapped_column(String(50), default="RESSOURCE", nullable=False)
    lie_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    lie_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

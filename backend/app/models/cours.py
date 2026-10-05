from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base
from app.models.base_model import uuid_value

STATUTS_COURS = (
    "BROUILLON",
    "SOUMIS_N1",
    "VALIDE_N1",
    "REJETE_N1",
    "SOUMIS_N2",
    "VALIDE_N2",
    "REJETE_N2",
    "PUBLIE",
    "ARCHIVE",
)


class Course(Base):
    __tablename__ = "cours"
    __table_args__ = (
        CheckConstraint(
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','REJETE_N1',"
            "'SOUMIS_N2','VALIDE_N2','REJETE_N2','PUBLIE','ARCHIVE')",
            name="ck_cours_statut",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    objectifs: Mapped[str | None] = mapped_column(Text)
    public_cible: Mapped[str | None] = mapped_column(Text)
    niveau: Mapped[str | None] = mapped_column(String(50))
    ton: Mapped[str | None] = mapped_column(String(50))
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
    statut: Mapped[str] = mapped_column(String(40), default="BROUILLON", nullable=False)
    cree_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    cree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    publie_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lecons: Mapped[list[Lesson]] = relationship(
        back_populates="course", cascade="all, delete-orphan"
    )


class Lesson(Base):
    __tablename__ = "lecons"
    __table_args__ = (
        UniqueConstraint("cours_id", "ordre"),
        CheckConstraint("ordre > 0"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False
    )
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    contenu_texte: Mapped[str | None] = mapped_column(Text)
    duree_estimee: Mapped[int | None] = mapped_column(Integer)
    statut: Mapped[str] = mapped_column(String(40), default="BROUILLON", nullable=False)
    course: Mapped[Course] = relationship(back_populates="lecons")


class CourseGeneration(Base):
    __tablename__ = "generations_ia"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False
    )
    demande: Mapped[str] = mapped_column(Text, nullable=False)
    resultat: Mapped[str | None] = mapped_column(Text)
    statut: Mapped[str] = mapped_column(String(30), default="EN_COURS", nullable=False)
    cree_par: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    cree_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CourseValidation(Base):
    __tablename__ = "validations_cours"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False
    )
    niveau: Mapped[int] = mapped_column(Integer, nullable=False)
    statut: Mapped[str] = mapped_column(String(30), nullable=False)
    commentaire: Mapped[str | None] = mapped_column(Text)
    valide_par: Mapped[str | None] = mapped_column(ForeignKey("utilisateurs.id", ondelete="RESTRICT"))
    date_action: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

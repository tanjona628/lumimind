from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base
from app.models.base_model import uuid_value


class TrainingSession(Base):
    __tablename__ = "sessions_formation"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    cours_id: Mapped[str] = mapped_column(
        ForeignKey("cours.id", ondelete="RESTRICT"), nullable=False
    )
    titre_annonce: Mapped[str] = mapped_column(String(255), nullable=False)
    date_debut: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    statut: Mapped[str] = mapped_column(String(30), default="BROUILLON", nullable=False)


class Enrollment(Base):
    __tablename__ = "inscriptions"
    __table_args__ = (UniqueConstraint("session_id", "apprenant_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions_formation.id", ondelete="RESTRICT"), nullable=False
    )
    apprenant_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="RESTRICT"), nullable=False
    )
    statut: Mapped[str] = mapped_column(String(30), default="INSCRIT", nullable=False)
    date_inscription: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Progression(Base):
    __tablename__ = "progressions"
    __table_args__ = (UniqueConstraint("inscription_id", "lecon_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    inscription_id: Mapped[str] = mapped_column(
        ForeignKey("inscriptions.id", ondelete="RESTRICT"), nullable=False
    )
    lecon_id: Mapped[str] = mapped_column(
        ForeignKey("lecons.id", ondelete="RESTRICT"), nullable=False
    )
    statut: Mapped[str] = mapped_column(String(30), default="A_FAIRE", nullable=False)
    date_debut: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    date_fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    temps_passe_secondes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    utilisateur_id: Mapped[str] = mapped_column(
        ForeignKey("utilisateurs.id", ondelete="CASCADE"), nullable=False
    )
    type: Mapped[str | None] = mapped_column(String(60))
    message: Mapped[str] = mapped_column(Text, nullable=False)
    lu: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    date_envoi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

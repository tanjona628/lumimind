from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base
from app.models.base_model import uuid_value


class Processus(Base):
    __tablename__ = "processus"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class LigneProduction(Base):
    __tablename__ = "lignes_production"
    __table_args__ = (UniqueConstraint("processus_id", "code"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    processus_id: Mapped[str] = mapped_column(
        ForeignKey("processus.id", ondelete="RESTRICT"), nullable=False
    )
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Plan(Base):
    __tablename__ = "plans"
    __table_args__ = (UniqueConstraint("ligne_id", "code"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    ligne_id: Mapped[str] = mapped_column(
        ForeignKey("lignes_production.id", ondelete="RESTRICT"), nullable=False
    )
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Fonction(Base):
    __tablename__ = "fonctions"
    __table_args__ = (UniqueConstraint("plan_id", "code"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    plan_id: Mapped[str] = mapped_column(
        ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False
    )
    source_gpao_id: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(100), nullable=False)
    libelle: Mapped[str] = mapped_column(String(255), nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    synchronise_le: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

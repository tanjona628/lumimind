from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base
from app.models.base_model import uuid_value


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (UniqueConstraint("lecon_id", "ordre"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    lecon_id: Mapped[str] = mapped_column(
        ForeignKey("lecons.id", ondelete="RESTRICT"), nullable=False
    )
    enonce: Mapped[str] = mapped_column(Text, nullable=False)
    type_question: Mapped[str] = mapped_column(String(40), nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)


class AnswerChoice(Base):
    __tablename__ = "choix_reponses"
    __table_args__ = (UniqueConstraint("question_id", "ordre"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    question_id: Mapped[str] = mapped_column(
        ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False
    )
    texte_choix: Mapped[str] = mapped_column(Text, nullable=False)
    est_correcte: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)


class EvaluationAttempt(Base):
    __tablename__ = "evaluations_tentatives"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    inscription_id: Mapped[str] = mapped_column(
        ForeignKey("inscriptions.id", ondelete="RESTRICT"), nullable=False
    )
    date_passage: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    note_obtenue: Mapped[float | None] = mapped_column(Numeric(5, 2))
    statut_reussite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class AttemptAnswer(Base):
    __tablename__ = "reponses_tentatives"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uuid_value)
    tentative_id: Mapped[str] = mapped_column(
        ForeignKey("evaluations_tentatives.id", ondelete="RESTRICT"), nullable=False
    )
    question_id: Mapped[str] = mapped_column(
        ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False
    )
    choix_id: Mapped[str | None] = mapped_column(
        ForeignKey("choix_reponses.id", ondelete="RESTRICT")
    )
    texte_reponse_libre: Mapped[str | None] = mapped_column(Text)

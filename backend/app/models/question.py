from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    evaluation_id: Mapped[int] = mapped_column(ForeignKey("evaluations.id"), index=True)
    enonce: Mapped[str] = mapped_column(Text)
    propositions: Mapped[str] = mapped_column(Text, default="[]")
    bonne_reponse: Mapped[int] = mapped_column(Integer, default=0)

    evaluation: Mapped["Evaluation"] = relationship(back_populates="questions")
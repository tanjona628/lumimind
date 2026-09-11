from __future__ import annotations

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base


class Evaluation(Base):
    __tablename__ = "evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    cours_id: Mapped[int] = mapped_column(ForeignKey("cours.id"), index=True)
    titre: Mapped[str] = mapped_column(String(255))

    questions: Mapped[list["Question"]] = relationship(
        back_populates="evaluation", cascade="all, delete-orphan"
    )
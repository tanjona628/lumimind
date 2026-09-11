from __future__ import annotations

from sqlalchemy import Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base
from app.models.enums import StatutCours


class Cours(Base):
    __tablename__ = "cours"

    id: Mapped[int] = mapped_column(primary_key=True)
    titre: Mapped[str] = mapped_column(String(255))
    description: Mapped[str] = mapped_column(Text, default="")
    statut: Mapped[StatutCours] = mapped_column(Enum(StatutCours), default=StatutCours.brouillon)
    manager_id: Mapped[int] = mapped_column(ForeignKey("utilisateurs.id"), nullable=True)

    modules: Mapped[list["Module"]] = relationship(
        back_populates="cours", cascade="all, delete-orphan"
    )
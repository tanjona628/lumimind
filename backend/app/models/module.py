from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base import Base


class Module(Base):
    __tablename__ = "modules"

    id: Mapped[int] = mapped_column(primary_key=True)
    cours_id: Mapped[int] = mapped_column(ForeignKey("cours.id"), index=True)
    titre: Mapped[str] = mapped_column(String(255))
    ordre: Mapped[int] = mapped_column(Integer, default=0)

    cours: Mapped["Cours"] = relationship(back_populates="modules")
    lecons: Mapped[list["Lecon"]] = relationship(back_populates="module", cascade="all, delete-orphan")
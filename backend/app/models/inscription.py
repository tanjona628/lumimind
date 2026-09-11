from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base


class Inscription(Base):
    __tablename__ = "inscriptions"
    __table_args__ = (UniqueConstraint("cours_id", "apprenant_id", name="uq_inscription_cours_apprenant"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    cours_id: Mapped[int] = mapped_column(ForeignKey("cours.id"), index=True)
    apprenant_id: Mapped[int] = mapped_column(ForeignKey("utilisateurs.id"), index=True)
    date_inscription: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    progression: Mapped[float] = mapped_column(Float, default=0.0)
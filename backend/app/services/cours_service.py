from sqlalchemy.orm import Session

from app.models.cours import Cours
from app.schemas.cours import CoursCree


def creer_cours(session: Session, donnees: CoursCree, manager_id: int | None = None) -> Cours:
    cours = Cours(**donnees.model_dump(), manager_id=manager_id)
    session.add(cours)
    session.commit()
    session.refresh(cours)
    return cours


def lister_cours(session: Session) -> list[Cours]:
    return session.query(Cours).order_by(Cours.id).all()


def obtenir_cours(session: Session, cours_id: int) -> Cours | None:
    return session.get(Cours, cours_id)
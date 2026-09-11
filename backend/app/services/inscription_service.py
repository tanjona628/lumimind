from sqlalchemy.orm import Session

from app.models.inscription import Inscription
from app.schemas.inscription import InscriptionCree


def inscrire(session: Session, donnees: InscriptionCree) -> Inscription:
    inscription = Inscription(**donnees.model_dump())
    session.add(inscription)
    session.commit()
    session.refresh(inscription)
    return inscription


def lister_inscriptions(session: Session) -> list[Inscription]:
    return session.query(Inscription).order_by(Inscription.id).all()
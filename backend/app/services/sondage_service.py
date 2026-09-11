from sqlalchemy.orm import Session

from app.models.sondage import Sondage
from app.schemas.sondage import SondageCree


def creer_sondage(session: Session, donnees: SondageCree) -> Sondage:
    sondage = Sondage(
        titre=donnees.titre,
        description=donnees.description,
        questions=str(donnees.questions),
    )
    session.add(sondage)
    session.commit()
    session.refresh(sondage)
    return sondage


def lister_sondages(session: Session) -> list[Sondage]:
    return session.query(Sondage).order_by(Sondage.id).all()
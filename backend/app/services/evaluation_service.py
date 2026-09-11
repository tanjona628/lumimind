from sqlalchemy.orm import Session

from app.models.evaluation import Evaluation
from app.schemas.evaluation import EvaluationCree


def creer_evaluation(session: Session, donnees: EvaluationCree) -> Evaluation:
    evaluation = Evaluation(**donnees.model_dump())
    session.add(evaluation)
    session.commit()
    session.refresh(evaluation)
    return evaluation


def lister_evaluations(session: Session, cours_id: int | None = None) -> list[Evaluation]:
    requete = session.query(Evaluation)
    if cours_id is not None:
        requete = requete.filter(Evaluation.cours_id == cours_id)
    return requete.order_by(Evaluation.id).all()
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.securite import exiger_role
from app.schemas.evaluation import EvaluationCree, EvaluationReponse
from app.services import evaluation_service

router = APIRouter()


@router.get("", response_model=list[EvaluationReponse])
def lister_evaluations(session: Session = Depends(obtenir_session)):
    return evaluation_service.lister_evaluations(session)


@router.post(
    "",
    response_model=EvaluationReponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(exiger_role("manager", "superadmin"))],
)
def creer_evaluation(donnees: EvaluationCree, session: Session = Depends(obtenir_session)):
    return evaluation_service.creer_evaluation(session, donnees)
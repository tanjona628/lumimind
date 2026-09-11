from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.securite import exiger_role
from app.schemas.sondage import SondageCree, SondageReponse
from app.services import sondage_service

router = APIRouter()


@router.get("", response_model=list[SondageReponse])
def lister_sondages(session: Session = Depends(obtenir_session)):
    return sondage_service.lister_sondages(session)


@router.post(
    "",
    response_model=SondageReponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(exiger_role("manager", "superadmin"))],
)
def creer_sondage(donnees: SondageCree, session: Session = Depends(obtenir_session)):
    return sondage_service.creer_sondage(session, donnees)
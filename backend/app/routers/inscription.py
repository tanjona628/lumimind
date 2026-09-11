from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.securite import exiger_role
from app.schemas.inscription import InscriptionCree, InscriptionReponse
from app.services import inscription_service

router = APIRouter()


@router.get("", response_model=list[InscriptionReponse])
def lister_inscriptions(session: Session = Depends(obtenir_session)):
    return inscription_service.lister_inscriptions(session)


@router.post(
    "",
    response_model=InscriptionReponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(exiger_role("manager", "superadmin"))],
)
def inscrire(donnees: InscriptionCree, session: Session = Depends(obtenir_session)):
    return inscription_service.inscrire(session, donnees)
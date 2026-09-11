from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.securite import exiger_role
from app.services import cours_service
from app.schemas.cours import CoursCree, CoursReponse

router = APIRouter()


@router.get("", response_model=list[CoursReponse])
def lister_cours(session: Session = Depends(obtenir_session)):
    return cours_service.lister_cours(session)


@router.get("/{cours_id}", response_model=CoursReponse)
def detail_cours(cours_id: int, session: Session = Depends(obtenir_session)):
    cours = cours_service.obtenir_cours(session, cours_id)
    if not cours:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cours introuvable")
    return cours


@router.post(
    "",
    response_model=CoursReponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(exiger_role("manager", "superadmin"))],
)
def creer_cours(donnees: CoursCree, session: Session = Depends(obtenir_session)):
    return cours_service.creer_cours(session, donnees)
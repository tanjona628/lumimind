from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.core.securite import exiger_role
from app.services.generation_ia_service import generer_cours

router = APIRouter()


class CadrageRequete(BaseModel):
    thematique: str
    public: str | None = None
    duree_estimee: str | None = None


@router.post("/generer", dependencies=[Depends(exiger_role("manager", "superadmin"))])
def generer(cadrage: CadrageRequete):
    try:
        return generer_cours(cadrage.model_dump())
    except ValueError as erreur:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(erreur))
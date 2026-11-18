from fastapi import APIRouter, Depends
from app.dependencies import RoleChecker, decode_access_token, get_roles
from app.services.identity.utilisateur_service import matricule_from_payload

router = APIRouter(prefix="/api/user", tags=["User"])
allow_user = RoleChecker(["apprenant", "manager", "superadmin"])


@router.get("/session")
def get_session_data(
    roles: list[str] = Depends(get_roles),
    payload: dict = Depends(decode_access_token),
):
    return {"roles": roles, "matricule": matricule_from_payload(payload)}


@router.get("/data", dependencies=[Depends(allow_user)])
def get_user_data():
    return {"status": "success", "data": "Données réservées aux utilisateurs"}

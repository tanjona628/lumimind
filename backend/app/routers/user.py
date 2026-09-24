from fastapi import APIRouter, Depends
from app.dependencies import RoleChecker

router = APIRouter(prefix="/api/user", tags=["User"])
allow_user = RoleChecker(["apprenant", "manager", "superadmin"])


@router.get("/data", dependencies=[Depends(allow_user)])
def get_user_data():
    return {"status": "success", "data": "Données réservées aux utilisateurs"}

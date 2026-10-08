from fastapi import APIRouter, Depends
from app.dependencies import RoleChecker

router = APIRouter(prefix="/api/admin", tags=["Admin"])
allow_admin = RoleChecker(["manager", "admin", "superadmin"])


@router.get("/data", dependencies=[Depends(allow_admin)])
def get_admin_data():
    return {"status": "success", "data": "Données confidentielles de l'espace Administration"}

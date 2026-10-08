from fastapi import Depends, HTTPException, status
from app.config import parametres
from app.dependencies import decode_access_token

CLIENT_ID = parametres.keycloak_client_id


# --------------------------------------------------------------------------
# 2. Extraction des rôles SPECIFIQUES au CLIENT
# --------------------------------------------------------------------------
def get_client_roles(payload: dict, client_id: str = CLIENT_ID) -> list[str]:
    """
    Extrait uniquement les rôles associés au Client ID spécifié
    depuis 'resource_access -> CLIENT_ID -> roles'.
    """
    resource_access = payload.get("resource_access", {})
    client_data = resource_access.get(client_id, {})
    return client_data.get("roles", [])


GROUPES_ROLES = {
    parametres.keycloak_group_apprenant: "apprenant",
    parametres.keycloak_group_manager: "manager",
    parametres.keycloak_group_admin: "admin",
    parametres.keycloak_group_superadmin: "superadmin",
}


def obtenir_acces_par_groupe(utilisateur: dict) -> dict:
    groupes = utilisateur.get("groups", [])
    if not isinstance(groupes, list):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Aucun groupe disponible pour l'utilisateur.",
        )

    for groupe in groupes:
        if groupe in GROUPES_ROLES:
            role = GROUPES_ROLES[groupe]
            route = {
                "apprenant": "/apprenant",
                "manager": "/manager",
                "admin": "/admin",
                "superadmin": "/superadmin",
            }[role]
            return {"role": role, "groupe": groupe, "route": route}

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Groupe utilisateur non autorisé.",
    )


def obtenir_roles_client(utilisateur: dict) -> list[str]:
    return get_client_roles(utilisateur, CLIENT_ID)


def obtenir_utilisateur_connecte(payload: dict = Depends(decode_access_token)) -> dict:
    return payload

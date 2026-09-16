from typing import List
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from app.config import parametres

app = FastAPI(title="FastAPI Keycloak Client-Roles RBAC")

# Configuration Keycloak
KEYCLOAK_URL = "http://192.168.12.170/keycloak/realms/luminess"
CLIENT_ID = "lumimind"  
ALGORITHM = "RS256"

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{KEYCLOAK_URL}/protocol/openid-connect/token"
)

# --------------------------------------------------------------------------
# 1. Décodage du token
# --------------------------------------------------------------------------
def decode_access_token(token: str = Depends(oauth2_scheme)) -> dict:
    try:
        payload = jwt.decode(
            token, 
            key="", 
            algorithms=[ALGORITHM], 
            options={"verify_signature": False} # Activer la vérification en production
        )
        return payload
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton d'accès invalide ou expiré.",
            headers={"WWW-Authenticate": "Bearer"},
        )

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

# --------------------------------------------------------------------------
# 3. Vérificateur de rôles Client (RBAC)
# --------------------------------------------------------------------------
class ClientRoleChecker:
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, payload: dict = Depends(decode_access_token)):
        # Récupération des rôles du client uniquement
        user_client_roles = get_client_roles(payload, CLIENT_ID)
        
        # Vérification des correspondances
        has_role = any(role in user_client_roles for role in self.allowed_roles)
        if not has_role:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Accès refusé. Rôles requis pour le client '{CLIENT_ID}' : {self.allowed_roles}"
            )
        return payload

# Instanciation des filtres de rôles
allow_admin = ClientRoleChecker(["admin"])
allow_user = ClientRoleChecker(["user", "admin"])

# --------------------------------------------------------------------------
# 4. Redirection dynamique basée sur les rôles Client
# --------------------------------------------------------------------------
@app.get("/dashboard")
def redirect_by_role(payload: dict = Depends(decode_access_token)):
    user_roles = get_client_roles(payload, CLIENT_ID)

    if "admin" in user_roles:
        return RedirectResponse(url="/admin-space", status_code=status.HTTP_303_SEE_OTHER)
    elif "user" in user_roles:
        return RedirectResponse(url="/user-space", status_code=status.HTTP_303_SEE_OTHER)
    else:
        return RedirectResponse(url="/unauthorized-space", status_code=status.HTTP_303_SEE_OTHER)

# --------------------------------------------------------------------------
# 5. Endpoints protégés
# --------------------------------------------------------------------------
@app.get("/admin-space", dependencies=[Depends(allow_admin)])
def admin_page():
    return {"message": f"Bienvenue Administrateur sur le client {CLIENT_ID} !"}

@app.get("/user-space", dependencies=[Depends(allow_user)])
def user_page():
    return {"message": f"Bienvenue Utilisateur sur le client {CLIENT_ID} !"}

@app.get("/unauthorized-space")
def default_page():
    return {"message": "Aucun rôle configuré sur ce client pour accéder aux pages réservées."}


GROUPES_ROLES = {
    parametres.keycloak_group_apprenant: "apprenant",
    parametres.keycloak_group_manager: "manager",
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
                "superadmin": "/superadmin",
            }[role]
            return {"role": role, "groupe": groupe, "route": route}

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Groupe utilisateur non autorisé.",
    )


def obtenir_roles_client(utilisateur: dict) -> list[str]:
    groupes = utilisateur.get("groups", [])
    if not isinstance(groupes, list):
        return []
    return [GROUPES_ROLES[groupe] for groupe in groupes if groupe in GROUPES_ROLES]


def obtenir_utilisateur_connecte(payload: dict = Depends(decode_access_token)) -> dict:
    return payload
from typing import List
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from app.config import settings

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.keycloak_base_url}/realms/{settings.keycloak_realm}/protocol/openid-connect/token"
)

def decode_access_token(token: str = Depends(oauth2_scheme)) -> dict:
    try:
        payload = jwt.decode(
            token, key="", algorithms=["RS256"], options={"verify_signature": False}
        )
        return payload
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton invalide ou expiré."
        )

def get_client_roles(payload: dict = Depends(decode_access_token)) -> list[str]:
    resource_access = payload.get("resource_access", {})
    client_data = resource_access.get(settings.keycloak_client_id, {})
    return client_data.get("roles", [])

class RoleChecker:
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, roles: list[str] = Depends(get_client_roles)):
        if not any(role in roles for role in self.allowed_roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Accès interdit pour ce rôle."
            )
        return True
import time
from typing import Any, List

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwk, jwt
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.services.identity.utilisateur_service import matricule_from_payload
from app.services.integrations.gpao_groups import (
    GpaoGroupsConfigurationError,
    is_active_gpao_operator,
)

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.keycloak_base_url}/realms/{settings.keycloak_realm}/protocol/openid-connect/token"
)

_jwks_cache: dict[str, Any] = {"keys": None, "expires_at": 0.0}


async def _get_jwks() -> list[dict[str, Any]]:
    if _jwks_cache["keys"] and _jwks_cache["expires_at"] > time.time():
        return _jwks_cache["keys"]

    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=False) as client:
            response = await client.get(settings.keycloak_jwks_url)
            response.raise_for_status()
            keys = response.json()["keys"]
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Impossible de récupérer les clés de signature Keycloak.",
        ) from error

    _jwks_cache.update({"keys": keys, "expires_at": time.time() + 300})
    return keys


async def decode_access_token(token: str = Depends(oauth2_scheme)) -> dict:
    try:
        header = jwt.get_unverified_header(token)
        key_data = next(
            key for key in await _get_jwks() if key.get("kid") == header.get("kid")
        )
        payload = jwt.decode(
            token,
            key=jwk.construct(key_data),
            algorithms=["RS256"],
            issuer=settings.keycloak_issuer,
            options={"verify_aud": False},
        )
        audience = payload.get("aud", [])
        audience = audience if isinstance(audience, list) else [audience]
        if (
            settings.keycloak_client_id not in audience
            and payload.get("azp") != settings.keycloak_client_id
        ):
            raise JWTError("Audience ou client autorise absent du token.")
        return payload
    except (JWTError, StopIteration, KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Jeton invalide ou expiré.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_client_roles(payload: dict = Depends(decode_access_token)) -> list[str]:
    resource_access = payload.get("resource_access", {})
    client_data = resource_access.get(settings.keycloak_client_id, {})
    return client_data.get("roles", [])


def get_roles(
    payload: dict = Depends(decode_access_token),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
) -> list[str]:
    resource_access = payload.get("resource_access", {})
    client_data = resource_access.get(settings.keycloak_client_id, {})
    client_roles = client_data.get("roles", [])
    realm_roles = payload.get("realm_access", {}).get("roles", [])
    group_roles = {
        settings.keycloak_group_apprenant: "apprenant",
        settings.keycloak_group_manager: "manager",
        settings.keycloak_group_admin: "admin",
        settings.keycloak_group_superadmin: "superadmin",
    }
    groups = payload.get("groups", [])
    if not isinstance(groups, list):
        groups = []
    mapped_group_roles = [
        group_roles[group]
        for group in groups
        if isinstance(group, str) and group in group_roles
    ]
    roles = client_roles + realm_roles + mapped_group_roles

    privileged_roles = {"manager", "admin", "superadmin"}
    if (
        "apprenant" not in roles
        and not privileged_roles.intersection(roles)
    ):
        matricule = matricule_from_payload(payload)
        if matricule:
            if gpao is None:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="La base GPAO n'est pas disponible pour vérifier le matricule.",
                )
            try:
                if is_active_gpao_operator(gpao, matricule):
                    roles.append("apprenant")
            except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Impossible de vérifier le matricule dans la base GPAO.",
                ) from error

    return list(dict.fromkeys(role for role in roles if isinstance(role, str)))


class RoleChecker:
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, roles: list[str] = Depends(get_roles)):
        if not any(role in roles for role in self.allowed_roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Accès interdit pour ce rôle.",
            )
        return True

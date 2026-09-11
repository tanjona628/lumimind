from functools import lru_cache
from typing import Any
from urllib.error import URLError
from urllib.request import urlopen

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import jwt
from jose.exceptions import JWTError

from app.config import parametres

def _issuer_keycloak() -> str:
    return f"{parametres.keycloak_url.rstrip('/')}/realms/{parametres.keycloak_realm}"


oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{_issuer_keycloak()}/protocol/openid-connect/token"
)


@lru_cache(maxsize=1)
def _recuperer_jwks() -> dict[str, Any]:
    url = f"{_issuer_keycloak()}/protocol/openid-connect/certs"
    try:
        with urlopen(url, timeout=5) as reponse:
            import json

            return json.load(reponse)
    except (OSError, URLError) as erreur:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le serveur Keycloak est indisponible",
        ) from erreur


def _cle_de_signature(token: str) -> Any:
    en_tete = jwt.get_unverified_header(token)
    kid = en_tete.get("kid")
    for cle in _recuperer_jwks().get("keys", []):
        if cle.get("kid") == kid:
            return cle
    _recuperer_jwks.cache_clear()
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Cle de signature Keycloak inconnue",
        headers={"WWW-Authenticate": "Bearer"},
    )


def obtenir_utilisateur_connecte(token: str = Depends(oauth2_scheme)) -> dict[str, Any]:
    try:
        return jwt.decode(
            token,
            _cle_de_signature(token),
            algorithms=["RS256"],
            audience=parametres.keycloak_client_id,
            issuer=_issuer_keycloak(),
        )
    except (JWTError, HTTPException) as erreur:
        if isinstance(erreur, HTTPException):
            raise erreur
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token Keycloak invalide ou expire",
            headers={"WWW-Authenticate": "Bearer"},
        ) from erreur


def exiger_role(*roles_requis: str):
    def verifier_role(utilisateur: dict[str, Any] = Depends(obtenir_utilisateur_connecte)) -> dict[str, Any]:
        roles_realm = utilisateur.get("realm_access", {}).get("roles", [])
        roles_client = utilisateur.get("resource_access", {}).get(
            parametres.keycloak_client_id, {}
        ).get("roles", [])
        roles_utilisateur = {*roles_realm, *roles_client}
        if not roles_utilisateur.intersection(roles_requis):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Role insuffisant pour cette operation",
            )
        return utilisateur

    return verifier_role



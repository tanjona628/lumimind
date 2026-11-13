import time
from typing import Any

import httpx
from fastapi import HTTPException, status
from app.config import settings

_admin_token_cache = {"token": None, "expires_at": 0}


async def get_admin_token() -> str:
    current_time = time.time()
    if (
        _admin_token_cache["token"]
        and _admin_token_cache["expires_at"] > current_time + 10
    ):
        return _admin_token_cache["token"]

    if not settings.keycloak_admin_client_id or not settings.keycloak_admin_client_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le client de service Keycloak Admin n’est pas configuré.",
        )

    url = f"{settings.keycloak_issuer}/protocol/openid-connect/token"
    payload = {
        "grant_type": "client_credentials",
        "client_id": settings.keycloak_admin_client_id,
        "client_secret": settings.keycloak_admin_client_secret,
    }

    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            reponse_http = await client.post(url, data=payload)
            reponse_http.raise_for_status()
            donnees_jeton = reponse_http.json()
            _admin_token_cache["token"] = donnees_jeton["access_token"]
            _admin_token_cache["expires_at"] = current_time + donnees_jeton.get("expires_in", 60)
            return _admin_token_cache["token"]
        except httpx.HTTPStatusError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Keycloak a refusé l’authentification du client Admin.",
            ) from error
        except httpx.HTTPError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Erreur de communication avec Keycloak Admin.",
            ) from error


async def fetch_user_client_roles_rest(user_id: str, client_uuid: str) -> list[str]:
    admin_token = await get_admin_token()
    url = f"{settings.keycloak_base_url}/admin/realms/{settings.keycloak_realm}/users/{user_id}/role-mappings/clients/{client_uuid}/composite"
    headers = {"Authorization": f"Bearer {admin_token}"}

    async with httpx.AsyncClient(timeout=5.0) as client:
        reponse_http = await client.get(url, headers=headers)
        if reponse_http.status_code != 200:
            return []
        return [role["name"] for role in reponse_http.json()]


def _public_user(user: dict[str, Any]) -> dict[str, str]:
    attributes = user.get("attributes") or {}
    raw_matricule = attributes.get("matricule")
    if isinstance(raw_matricule, (list, tuple)):
        raw_matricule = raw_matricule[0] if raw_matricule else None
    matricule = str(raw_matricule or user.get("username") or "")
    name = " ".join(
        part for part in (str(user.get("firstName") or "").strip(), str(user.get("lastName") or "").strip()) if part
    )
    return {
        "id": str(user.get("id") or ""),
        "matricule": matricule,
        "nom": name or str(user.get("name") or user.get("username") or "Utilisateur sans nom"),
    }


async def _fetch_keycloak_users(
    search: str,
    first: int,
    max_results: int,
) -> list[dict[str, Any]]:
    admin_token = await get_admin_token()
    url = f"{settings.keycloak_base_url}/admin/realms/{settings.keycloak_realm}/users"
    headers = {"Authorization": f"Bearer {admin_token}"}
    params: dict[str, str | int] = {
        "first": first,
        "max": max_results,
        "briefRepresentation": "false",
    }
    if search:
        params["search"] = search

    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            response = await client.get(
                url,
                headers=headers,
                params=params,
            )
            response.raise_for_status()
            users = response.json()
            if not isinstance(users, list):
                raise TypeError("La réponse Keycloak doit être une liste d’utilisateurs.")
            return users
        except (httpx.HTTPError, ValueError, TypeError) as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Impossible de rechercher les utilisateurs assignables dans Keycloak.",
            ) from error


def _utilisateurs_publics(users: list[dict[str, Any]]) -> list[dict[str, str]]:
    return sorted(
        (
            mapped
            for mapped in (_public_user(user) for user in users)
            if mapped["id"] and mapped["matricule"]
        ),
        key=lambda user: (user["nom"].casefold(), user["matricule"].casefold()),
    )


async def search_assignable_users(search: str, first: int = 0) -> list[dict[str, str]]:
    search = search.strip()
    if search and len(search) < 2:
        return []
    users = await _fetch_keycloak_users(search, first if not search else 0, 100 if not search else 10)
    return _utilisateurs_publics(users)


async def get_all_assignable_users() -> list[dict[str, str]]:
    users: list[dict[str, Any]] = []
    first = 0
    while True:
        page = await _fetch_keycloak_users("", first, 100)
        users.extend(page)
        if len(page) < 100:
            break
        first += len(page)
    return _utilisateurs_publics(users)


async def fetch_assignable_user(user_id: str) -> dict[str, str] | None:
    admin_token = await get_admin_token()
    url = f"{settings.keycloak_base_url}/admin/realms/{settings.keycloak_realm}/users/{user_id}"
    headers = {"Authorization": f"Bearer {admin_token}"}

    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            response = await client.get(url, headers=headers)
            if response.status_code == 404:
                return None
            response.raise_for_status()
            user = _public_user(response.json())
        except (httpx.HTTPError, ValueError, TypeError) as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Impossible de vérifier l’utilisateur dans Keycloak.",
            ) from error

    return user if user["id"] and user["matricule"] else None

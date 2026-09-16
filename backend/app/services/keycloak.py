import time
import httpx
from fastapi import HTTPException, status
from app.config import settings

_admin_token_cache = {"token": None, "expires_at": 0}

async def get_admin_token() -> str:
    current_time = time.time()
    if _admin_token_cache["token"] and _admin_token_cache["expires_at"] > current_time + 10:
        return _admin_token_cache["token"]

    url = f"{settings.keycloak_base_url}/realms/{settings.keycloak_realm}/protocol/openid-connect/token"
    payload = {
        "grant_type": "client_credentials",
        "client_id": settings.keycloak_admin_client_id,
        "client_secret": settings.keycloak_admin_client_secret,
    }

    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            res = await client.post(url, data=payload)
            res.raise_for_status()
            data = res.json()
            _admin_token_cache["token"] = data["access_token"]
            _admin_token_cache["expires_at"] = current_time + data.get("expires_in", 60)
            return _admin_token_cache["token"]
        except httpx.HTTPError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Erreur de communication avec Keycloak Admin."
            )

async def fetch_user_client_roles_rest(user_id: str, client_uuid: str) -> list[str]:
    admin_token = await get_admin_token()
    url = f"{settings.keycloak_base_url}/admin/realms/{settings.keycloak_realm}/users/{user_id}/role-mappings/clients/{client_uuid}/composite"
    headers = {"Authorization": f"Bearer {admin_token}"}

    async with httpx.AsyncClient(timeout=5.0) as client:
        res = await client.get(url, headers=headers)
        if res.status_code != 200:
            return []
        return [r["name"] for r in res.json()]
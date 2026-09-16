from secrets import token_urlsafe
from time import time
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Cookie, HTTPException, Response, status
from fastapi.responses import RedirectResponse
from jose import JWTError, jwt

from app.config import settings

router = APIRouter(prefix="/api/auth", tags=["Authentification"])
_sessions: dict[str, tuple[dict, float]] = {}


@router.get("/login")
def login():
    state = token_urlsafe(32)
    redirect_uri = "http://localhost:8000/api/auth/callback"
    query = urlencode({
        "client_id": settings.keycloak_client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid",
        "state": state,
    })
    response = RedirectResponse(
        f"{settings.keycloak_base_url}/realms/{settings.keycloak_realm}"
        f"/protocol/openid-connect/auth?{query}"
    )
    response.set_cookie("oauth_state", state, httponly=True, samesite="lax")
    return response


@router.get("/callback")
async def callback(code: str, state: str, oauth_state: str | None = Cookie(default=None)):
    if not oauth_state or state != oauth_state:
        raise HTTPException(status_code=400, detail="Etat OAuth2 invalide.")

    redirect_uri = "http://localhost:8000/api/auth/callback"
    token_url = (
        f"{settings.keycloak_base_url}/realms/{settings.keycloak_realm}"
        "/protocol/openid-connect/token"
    )
    form = {
        "grant_type": "authorization_code",
        "client_id": settings.keycloak_client_id,
        "client_secret": settings.keycloak_client_secret,
        "code": code,
        "redirect_uri": redirect_uri,
    }

    try:
        async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
            result = await client.post(token_url, data=form)
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Keycloak est inaccessible depuis le backend.",
        ) from error

    if result.status_code != 200:
        raise HTTPException(status_code=401, detail="Echange du code Keycloak refuse.")

    try:
        payload = jwt.get_unverified_claims(result.json()["access_token"])
    except (KeyError, JWTError) as error:
        raise HTTPException(status_code=401, detail="Token Keycloak invalide.") from error

    session_id = token_urlsafe(32)
    _sessions[session_id] = (payload, time() + 3600)
    response = RedirectResponse("http://localhost:4200/redirect")
    response.delete_cookie("oauth_state")
    response.set_cookie("session_id", session_id, httponly=True, samesite="lax")
    return response


@router.get("/me")
def current_user(session_id: str | None = Cookie(default=None)):
    if not session_id or session_id not in _sessions:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session absente.")
    payload, expires_at = _sessions[session_id]
    if expires_at <= time():
        _sessions.pop(session_id, None)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expiree.")
    return payload


@router.post("/logout")
def logout(response: Response, session_id: str | None = Cookie(default=None)):
    if session_id:
        _sessions.pop(session_id, None)
    response.delete_cookie("session_id")
    return {"status": "ok"}

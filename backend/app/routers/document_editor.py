from __future__ import annotations

import hmac
import re
import secrets
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Lock
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from jose import JWTError, jwt

from app.config import settings
from app.dependencies import RoleChecker, decode_access_token

router = APIRouter(prefix="/api/document-editor", tags=["Document editor"])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])

STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "editor_sessions"
MAX_FILE_SIZE = 100 * 1024 * 1024
EDITABLE_TYPES = {
    ".doc", ".docx", ".odt", ".rtf", ".txt",
    ".xls", ".xlsx", ".ods", ".csv",
    ".ppt", ".pptx", ".odp", ".pdf",
}
DOCUMENT_TYPES = {
    ".doc": "word", ".docx": "word", ".odt": "word", ".rtf": "word", ".txt": "word",
    ".xls": "cell", ".xlsx": "cell", ".ods": "cell", ".csv": "cell",
    ".ppt": "slide", ".pptx": "slide", ".odp": "slide", ".pdf": "word",
}

_sessions: dict[str, dict[str, Any]] = {}
_lock = Lock()


def _safe_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")
    return cleaned or "document"


def _require_settings() -> None:
    if not settings.onlyoffice_jwt_secret:
        raise HTTPException(status_code=503, detail="Le secret JWT ONLYOFFICE n’est pas configuré.")


def _verify_editor_token(authorization: str | None) -> None:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Jeton ONLYOFFICE manquant.")
    try:
        jwt.decode(
            authorization.removeprefix("Bearer "),
            settings.onlyoffice_jwt_secret,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except JWTError as error:
        raise HTTPException(status_code=401, detail="Jeton ONLYOFFICE invalide.") from error


def _get_session(session_id: str, access_token: str) -> dict[str, Any]:
    with _lock:
        session = _sessions.get(session_id)
    if session is None or not hmac.compare_digest(session["access_token"], access_token):
        raise HTTPException(status_code=404, detail="Session d’édition introuvable.")
    if datetime.now(UTC) - session["created_at"] > timedelta(hours=24):
        with _lock:
            _sessions.pop(session_id, None)
        shutil.rmtree(Path(session["path"]).parent, ignore_errors=True)
        raise HTTPException(status_code=410, detail="La session d’édition a expiré.")
    return session


@router.post("/sessions", dependencies=[Depends(allow_manager)])
async def create_session(
    file: UploadFile = File(...),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    _require_settings()
    filename = _safe_filename(file.filename or "document")
    extension = Path(filename).suffix.lower()
    if extension not in EDITABLE_TYPES:
        raise HTTPException(status_code=415, detail="ONLYOFFICE ne prend pas en charge ce format.")

    session_id = str(uuid4())
    access_token = secrets.token_urlsafe(32)
    destination = STORAGE_ROOT / session_id / filename
    destination.parent.mkdir(parents=True, exist_ok=True)
    size = 0
    try:
        with destination.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_FILE_SIZE:
                    raise HTTPException(status_code=413, detail="Le fichier dépasse la limite de 100 Mo.")
                output.write(chunk)
    except Exception:
        shutil.rmtree(destination.parent, ignore_errors=True)
        raise
    finally:
        await file.close()

    backend_url = settings.onlyoffice_backend_url.rstrip("/")
    query = f"access_token={access_token}"
    editor_config: dict[str, Any] = {
        "document": {
            "fileType": extension.removeprefix("."),
            "key": session_id,
            "title": filename,
            "url": f"{backend_url}/api/document-editor/sessions/{session_id}/file?{query}",
            "permissions": {"edit": True, "download": True, "print": True},
        },
        "documentType": DOCUMENT_TYPES[extension],
        "editorConfig": {
            "mode": "edit",
            "callbackUrl": f"{backend_url}/api/document-editor/sessions/{session_id}/callback?{query}",
            "user": {
                "id": str(payload.get("sub") or "manager"),
                "name": str(payload.get("name") or payload.get("preferred_username") or "Manager"),
            },
        },
    }
    editor_config["token"] = jwt.encode(editor_config, settings.onlyoffice_jwt_secret, algorithm="HS256")

    session = {
        "path": str(destination),
        "filename": filename,
        "access_token": access_token,
        "created_at": datetime.now(UTC),
        "key": session_id,
        "last_saved_at": None,
    }
    with _lock:
        _sessions[session_id] = session

    return {
        "sessionId": session_id,
        "documentServerUrl": settings.onlyoffice_url.rstrip("/"),
        "config": editor_config,
    }


@router.get("/sessions/{session_id}/file")
def get_editor_file(session_id: str, access_token: str = Query(...)):
    session = _get_session(session_id, access_token)
    return FileResponse(session["path"], filename=session["filename"])


@router.post("/sessions/{session_id}/callback")
async def save_editor_callback(
    session_id: str,
    data: dict[str, Any],
    access_token: str = Query(...),
    authorization: str | None = Header(default=None),
):
    _require_settings()
    _verify_editor_token(authorization)
    session = _get_session(session_id, access_token)
    if data.get("key") != session["key"]:
        raise HTTPException(status_code=400, detail="Clé de document ONLYOFFICE invalide.")

    if data.get("status") not in (2, 6):
        return {"error": 0}

    download_url = data.get("url")
    parsed_url = urlsplit(download_url if isinstance(download_url, str) else "")
    allowed_hosts = {
        "onlyoffice",
        "host.docker.internal",
        urlsplit(settings.onlyoffice_url).hostname,
    }
    if parsed_url.scheme not in {"http", "https"} or parsed_url.hostname not in allowed_hosts:
        raise HTTPException(status_code=400, detail="URL de document ONLYOFFICE non autorisée.")

    destination = Path(session["path"])
    temporary_path = destination.with_name(f"{destination.name}.pending")
    size = 0
    try:
        async with httpx.AsyncClient(timeout=60, trust_env=False, follow_redirects=False) as client:
            async with client.stream("GET", download_url) as response:
                response.raise_for_status()
                with temporary_path.open("wb") as output:
                    async for chunk in response.aiter_bytes(1024 * 1024):
                        size += len(chunk)
                        if size > MAX_FILE_SIZE:
                            raise HTTPException(status_code=413, detail="Le document modifié dépasse 100 Mo.")
                        output.write(chunk)
        temporary_path.replace(destination)
    except Exception:
        temporary_path.unlink(missing_ok=True)
        raise

    session["last_saved_at"] = datetime.now(UTC)
    return {"error": 0}


@router.get("/sessions/{session_id}/download", dependencies=[Depends(allow_manager)])
def download_edited_file(session_id: str, payload: dict[str, Any] = Depends(decode_access_token)):
    with _lock:
        session = _sessions.get(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session d’édition introuvable.")
    return FileResponse(session["path"], filename=session["filename"])
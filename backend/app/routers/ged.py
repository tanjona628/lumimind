from __future__ import annotations

import hashlib
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse

from app.dependencies import RoleChecker, decode_access_token

router = APIRouter(prefix="/api/ged", tags=["GED"])
allow_manager = RoleChecker(["manager", "superadmin"])

STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "ged"
MAX_FILE_SIZE = 20 * 1024 * 1024
ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods",
    ".ppt", ".pptx", ".odp", ".txt", ".csv", ".png", ".jpg",
    ".jpeg", ".webp", ".svg",
}

_documents: dict[str, dict[str, Any]] = {}
_lock = Lock()


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _safe_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")
    return cleaned or "document"


def _user_id(payload: dict[str, Any]) -> str:
    return str(payload.get("preferred_username") or payload.get("sub") or "manager")


def _public_version(version: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in version.items() if key != "path"}


def _public_document(document: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in document.items()
        if key not in {"versions", "history"}
    } | {
        "versions": [_public_version(version) for version in document["versions"]],
        "version_count": len(document["versions"]),
    }


async def _save_upload(upload: UploadFile, destination: Path) -> tuple[int, str]:
    size = 0
    digest = hashlib.sha256()
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("wb") as output:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_FILE_SIZE:
                destination.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Le fichier dépasse la limite de 20 Mo.")
            digest.update(chunk)
            output.write(chunk)
    return size, digest.hexdigest()


def _validate_upload(upload: UploadFile) -> str:
    filename = _safe_filename(upload.filename or "document")
    extension = Path(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
        raise HTTPException(
            status_code=400,
            detail=f"Extension '{extension or '(aucune)'}' non autorisée. Formats acceptés : {allowed}.",
        )
    return filename


def _audit(document: dict[str, Any], action: str, user_id: str, details: str) -> None:
    document["history"].append({
        "id": str(uuid.uuid4()),
        "action": action,
        "user_id": user_id,
        "date": _now(),
        "details": details,
    })


@router.get("/documents", dependencies=[Depends(allow_manager)])
def list_documents():
    with _lock:
        return [_public_document(document) for document in _documents.values() if not document["archived"]]


@router.get("/documents/{document_id}", dependencies=[Depends(allow_manager)])
def get_document(document_id: str):
    document = _documents.get(document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")
    return _public_document(document)


@router.get("/documents/{document_id}/history", dependencies=[Depends(allow_manager)])
def get_document_history(document_id: str):
    document = _documents.get(document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")
    return document["history"]


@router.post("/documents", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
async def upload_document(
    file: UploadFile = File(...),
    titre: str = Form(...),
    description: str = Form(""),
    processus_id: str = Form(...),
    ligne_id: str = Form(...),
    plan_id: str = Form(...),
    fonction_id: str = Form(...),
    commentaire: str = Form(""),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    filename = _validate_upload(file)
    document_id = str(uuid.uuid4())
    version_id = str(uuid.uuid4())
    path = STORAGE_ROOT / document_id / f"v1_{filename}"
    size, digest = await _save_upload(file, path)
    user_id = _user_id(payload)
    document = {
        "id": document_id,
        "titre": titre.strip(),
        "description": description.strip(),
        "processus_id": processus_id,
        "ligne_id": ligne_id,
        "plan_id": plan_id,
        "fonction_id": fonction_id,
        "created_at": _now(),
        "created_by": user_id,
        "archived": False,
        "current_version": 1,
        "versions": [{
            "id": version_id,
            "number": 1,
            "filename": filename,
            "size": size,
            "sha256": digest,
            "mime_type": file.content_type or "application/octet-stream",
            "comment": commentaire.strip(),
            "uploaded_by": user_id,
            "uploaded_at": _now(),
            "path": str(path),
        }],
        "history": [],
    }
    _audit(document, "CREATE_DOCUMENT", user_id, "Document créé avec la version 1.")
    with _lock:
        _documents[document_id] = document
    return _public_document(document)


@router.post("/documents/{document_id}/versions", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
async def upload_version(
    document_id: str,
    file: UploadFile = File(...),
    commentaire: str = Form(""),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    document = _documents.get(document_id)
    if document is None or document["archived"]:
        raise HTTPException(status_code=404, detail="Document GED introuvable ou archivé.")
    filename = _validate_upload(file)
    user_id = _user_id(payload)
    with _lock:
        number = len(document["versions"]) + 1
        version_id = str(uuid.uuid4())
        path = STORAGE_ROOT / document_id / f"v{number}_{filename}"
        size, digest = await _save_upload(file, path)
        version = {
            "id": version_id,
            "number": number,
            "filename": filename,
            "size": size,
            "sha256": digest,
            "mime_type": file.content_type or "application/octet-stream",
            "comment": commentaire.strip(),
            "uploaded_by": user_id,
            "uploaded_at": _now(),
            "path": str(path),
        }
        document["versions"].append(version)
        document["current_version"] = number
        _audit(document, "UPLOAD_VERSION", user_id, f"Version {number} ajoutée.")
    return _public_document(document)


@router.get("/documents/{document_id}/versions/{version_id}/download", dependencies=[Depends(allow_manager)])
def download_version(document_id: str, version_id: str):
    document = _documents.get(document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")
    version = next((item for item in document["versions"] if item["id"] == version_id), None)
    if version is None or not Path(version["path"]).is_file():
        raise HTTPException(status_code=404, detail="Version GED introuvable.")
    return FileResponse(version["path"], filename=version["filename"], media_type=version["mime_type"])
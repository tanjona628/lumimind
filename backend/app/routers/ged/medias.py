"""Routes des médias utilisés par l'éditeur de cours."""

from __future__ import annotations

import re
import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.dependencies import RoleChecker
from app.routers.ged import config
from app.routers.ged.storage import save_upload, validate_upload

router = APIRouter()

_MEDIA_ID_RE = re.compile(r"[0-9a-f]{32}")


def cleanup_temp_media() -> None:
    """Supprime les médias temporaires abandonnés."""
    config.TEMP_MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    for temp_file in config.TEMP_MEDIA_ROOT.iterdir():
        if temp_file.is_file():
            temp_file.unlink()


def extract_media_ids(contenu: str | None) -> set[str]:
    """Extrait les identifiants numériques des médias présents dans un contenu HTML."""
    if not contenu:
        return set()
    return {match.group(0) for match in _MEDIA_ID_RE.finditer(contenu)}


def persist_course_media(course_media: set[str]) -> None:
    """Déplace les médias temporaires vers le stockage permanent."""
    permanent_root = config.MEDIA_ROOT
    permanent_root.mkdir(parents=True, exist_ok=True)

    for media_id in sorted(course_media):
        temp_files = list(config.TEMP_MEDIA_ROOT.glob(f"{media_id}.*"))
        if not temp_files:
            continue
        target = permanent_root / temp_files[0].name
        shutil.move(str(temp_files[0]), str(target))


def remove_course_media(course_media: set[str]) -> None:
    """Supprime les fichiers média d'un cours."""
    for media_id in sorted(course_media):
        for path in sorted(config.MEDIA_ROOT.glob(f"{media_id}.*")):
            path.unlink(missing_ok=True)


def cleanup_course_media(contenu: str | None) -> set[str]:
    """Retourne les médias présents dans des contenus et les nettoie de leurs anciens doublons."""
    return extract_media_ids(contenu)


@router.post(
    "/media",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(RoleChecker(["manager", "admin", "superadmin"]))],
)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
):
    filename = validate_upload(file)
    extension = Path(filename).suffix.lower()
    mime_type = config.MEDIA_CONTENT_TYPES.get(extension)
    if mime_type is None:
        raise HTTPException(
            status_code=400,
            detail="Ce format de média n’est pas accepté.",
        )

    media_id = uuid.uuid4().hex
    await save_upload(
        file, config.TEMP_MEDIA_ROOT / f"{media_id}{extension}", config.MAX_MEDIA_SIZE
    )
    return {
        "url": str(request.url_for("ged_get_media", media_id=media_id)),
        "filename": filename,
        "mime_type": mime_type,
    }


@router.get("/media/{media_id}", name="ged_get_media")
def get_media(media_id: str):
    if not re.fullmatch(r"[0-9a-f]{32}", media_id):
        raise HTTPException(status_code=404, detail="Photo introuvable.")

    for extension, mime_type in config.MEDIA_CONTENT_TYPES.items():
        for root in (config.MEDIA_ROOT, config.TEMP_MEDIA_ROOT):
            path = root / f"{media_id}{extension}"
            if path.is_file():
                return FileResponse(
                    path,
                    media_type=mime_type,
                    headers={
                        "Content-Disposition": "inline",
                        "X-Content-Type-Options": "nosniff",
                    },
                )
    raise HTTPException(status_code=404, detail="Média introuvable.")

"""Routes des médias (photos) utilisées par l'éditeur de cours."""

from __future__ import annotations

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.dependencies import RoleChecker
from app.routers.ged import config
from app.routers.ged.storage import save_upload, validate_upload

router = APIRouter()


@router.post(
    "/media",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(RoleChecker(["manager", "superadmin"]))],
)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
):
    filename = validate_upload(file)
    extension = Path(filename).suffix.lower()
    mime_type = config.IMAGE_CONTENT_TYPES.get(extension)
    if mime_type is None:
        raise HTTPException(
            status_code=400,
            detail="Seules les photos PNG, JPEG, GIF, WebP et AVIF sont acceptées.",
        )

    media_id = uuid.uuid4().hex
    await save_upload(
        file, config.MEDIA_ROOT / f"{media_id}{extension}", config.MAX_MEDIA_SIZE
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

    for extension, mime_type in config.IMAGE_CONTENT_TYPES.items():
        path = config.MEDIA_ROOT / f"{media_id}{extension}"
        if path.is_file():
            return FileResponse(
                path,
                media_type=mime_type,
                headers={
                    "Content-Disposition": "inline",
                    "X-Content-Type-Options": "nosniff",
                },
            )
    raise HTTPException(status_code=404, detail="Photo introuvable.")

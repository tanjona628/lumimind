from __future__ import annotations

import os
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile

QUIZ_OPTION_IMAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "quiz_option_images"
MAX_QUIZ_OPTION_IMAGE_SIZE = 5 * 1024 * 1024
IMAGE_FORMATS = {
    "image/jpeg": (".jpg", lambda signature: signature.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda signature: signature.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (".webp", lambda signature: signature[:4] == b"RIFF" and signature[8:12] == b"WEBP"),
    "image/gif": (".gif", lambda signature: signature.startswith((b"GIF87a", b"GIF89a"))),
    "image/bmp": (".bmp", lambda signature: signature.startswith(b"BM")),
    "image/avif": (".avif", lambda signature: signature[4:8] == b"ftyp" and signature[8:12] in {b"avif", b"avis"}),
    "image/svg+xml": (
        ".svg",
        lambda signature: b"<svg" in signature.lower() or b":svg" in signature.lower(),
    ),
}


def quiz_option_image_path(image_id: str) -> Path:
    try:
        safe_id = str(UUID(image_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Image de réponse introuvable.") from error
    matches = list(QUIZ_OPTION_IMAGE_ROOT.glob(f"{safe_id}.*"))
    if len(matches) != 1:
        raise HTTPException(status_code=404, detail="Image de réponse introuvable.")
    return matches[0]


async def save_quiz_option_image(upload: UploadFile) -> Path:
    image_format = IMAGE_FORMATS.get(upload.content_type or "")
    if image_format is None:
        raise HTTPException(status_code=400, detail="Formats acceptés : JPEG, PNG et WebP.")

    extension, signature_check = image_format
    image_id = uuid4()
    destination = QUIZ_OPTION_IMAGE_ROOT / f"{image_id}{extension}"
    temporary = destination.with_name(f".{image_id}.tmp")
    size = 0
    signature = bytearray()

    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        with temporary.open("wb") as output:
            while chunk := await upload.read(256 * 1024):
                size += len(chunk)
                if size > MAX_QUIZ_OPTION_IMAGE_SIZE:
                    raise HTTPException(status_code=413, detail="Une image ne peut pas dépasser 5 Mio.")
                if len(signature) < 256:
                    signature.extend(chunk[: 256 - len(signature)])
                output.write(chunk)

        if size == 0 or not signature_check(bytes(signature)):
            raise HTTPException(status_code=400, detail="Le contenu transmis n’est pas une image valide.")
        os.replace(temporary, destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

    return destination

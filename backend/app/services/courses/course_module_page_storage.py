from __future__ import annotations

import os
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile

from app.services.courses.course_pdf_storage import COURSE_PDF_ROOT

MAX_MODULE_PAGE_SIZE = 3 * 1024 * 1024


def course_module_page_path(course_id: str, module_id: str, page_number: int) -> Path:
    try:
        safe_course_id = str(UUID(course_id))
        safe_module_id = str(UUID(module_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Module ou cours introuvable.") from error
    if page_number < 1:
        raise HTTPException(status_code=404, detail="Page de module introuvable.")
    return COURSE_PDF_ROOT / safe_course_id / "modules" / safe_module_id / f"{page_number}.webp"


async def save_course_module_page(
    course_id: str,
    module_id: str,
    page_number: int,
    upload: UploadFile,
) -> Path:
    if upload.content_type != "image/webp":
        raise HTTPException(status_code=400, detail="Seules les images WebP sont acceptées.")

    destination = course_module_page_path(course_id, module_id, page_number)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".{uuid4().hex}.tmp")
    size = 0
    signature = bytearray()

    try:
        with temporary.open("wb") as output:
            while chunk := await upload.read(256 * 1024):
                size += len(chunk)
                if size > MAX_MODULE_PAGE_SIZE:
                    raise HTTPException(status_code=413, detail="Une page image ne peut pas dépasser 3 Mio.")
                if len(signature) < 12:
                    signature.extend(chunk[: 12 - len(signature)])
                output.write(chunk)

        if size < 12 or bytes(signature[:4]) != b"RIFF" or bytes(signature[8:12]) != b"WEBP":
            raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas une image WebP valide.")

        os.replace(temporary, destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

    return destination

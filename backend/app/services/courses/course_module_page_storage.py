from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.storage.object_storage import cached_object_path, put_file

MAX_MODULE_PAGE_SIZE = 3 * 1024 * 1024


def course_module_page_key(course_id: str, module_id: str, page_number: int) -> str:
    try:
        safe_course_id = str(UUID(course_id))
        safe_module_id = str(UUID(module_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Module ou cours introuvable.") from error
    if page_number < 1:
        raise HTTPException(status_code=404, detail="Page de module introuvable.")
    return (
        f"courses/{safe_course_id}/modules/{safe_module_id}/pages/"
        f"{page_number}.webp"
    )


def course_module_page_path(course_id: str, module_id: str, page_number: int) -> Path:
    return cached_object_path(course_module_page_key(course_id, module_id, page_number))


async def save_course_module_page(
    course_id: str,
    module_id: str,
    page_number: int,
    upload: UploadFile,
) -> Path:
    if upload.content_type != "image/webp":
        raise HTTPException(status_code=400, detail="Seules les images WebP sont acceptées.")

    with TemporaryDirectory(prefix="course-module-page-") as directory:
        temporary = Path(directory) / "page.webp"
        size = 0
        signature = bytearray()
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

        key = course_module_page_key(course_id, module_id, page_number)
        await run_in_threadpool(put_file, key, temporary, "image/webp")

    return cached_object_path(key)

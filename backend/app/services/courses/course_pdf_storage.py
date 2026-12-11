from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.storage.object_storage import (
    cached_object_path,
    delete_object,
    delete_prefix,
    object_exists,
    put_file,
)

MAX_COURSE_PDF_SIZE = 20 * 1024 * 1024


def course_pdf_key(course_id: str) -> str:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    return f"courses/{safe_course_id}/source/document.pdf"


def course_pdf_path(course_id: str) -> Path:
    return cached_object_path(course_pdf_key(course_id))


def course_pdf_exists(course_id: str) -> bool:
    return object_exists(course_pdf_key(course_id))


async def save_course_pdf(course_id: str, upload: UploadFile) -> Path:
    filename = Path(upload.filename or "").name
    if Path(filename).suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Seuls les fichiers PDF peuvent être enregistrés.")
    if upload.content_type not in {"application/pdf", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un PDF.")

    with TemporaryDirectory(prefix="course-pdf-") as directory:
        temporary = Path(directory) / "document.pdf"
        size = 0
        signature = bytearray()
        with temporary.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_COURSE_PDF_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Le PDF du cours ne peut pas dépasser 20 Mio.",
                    )
                if len(signature) < 5:
                    signature.extend(chunk[: 5 - len(signature)])
                output.write(chunk)

        if size == 0:
            raise HTTPException(status_code=400, detail="Le fichier PDF est vide.")
        if bytes(signature) != b"%PDF-":
            raise HTTPException(status_code=400, detail="Le contenu du fichier n’est pas un PDF valide.")

        key = course_pdf_key(course_id)
        await run_in_threadpool(put_file, key, temporary, "application/pdf")
    for extension in ("docx", "pptx", "xlsx"):
        delete_object(key_for_course_document(course_id, extension))
    return cached_object_path(key)


def delete_course_pdf(course_id: str) -> None:
    key = course_pdf_key(course_id)
    delete_prefix(key.removesuffix("document.pdf"))


def key_for_course_document(course_id: str, extension: str) -> str:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    return f"courses/{safe_course_id}/source/document.{extension}"

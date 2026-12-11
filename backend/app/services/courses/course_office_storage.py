from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID
import zipfile

from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.storage.object_storage import (
    cached_object_path,
    delete_object,
    object_exists,
    put_file,
)

MAX_COURSE_OFFICE_SIZE = 50 * 1024 * 1024
MAX_EXPANDED_OFFICE_SIZE = 250 * 1024 * 1024

_DOCUMENTS = {
    "pptx": (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ("[Content_Types].xml", "ppt/presentation.xml"),
        "PowerPoint",
    ),
    "xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ("[Content_Types].xml", "xl/workbook.xml"),
        "Excel",
    ),
}


def course_office_key(course_id: str, document_type: str) -> str:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    if document_type not in _DOCUMENTS:
        raise ValueError(f"Format Office non pris en charge : {document_type}")
    return f"courses/{safe_course_id}/source/document.{document_type}"


def course_office_path(course_id: str, document_type: str) -> Path:
    return cached_object_path(course_office_key(course_id, document_type))


def course_office_exists(course_id: str, document_type: str) -> bool:
    return object_exists(course_office_key(course_id, document_type))


async def save_course_office_document(
    course_id: str,
    upload: UploadFile,
    document_type: str,
) -> Path:
    if document_type not in _DOCUMENTS:
        raise ValueError(f"Format Office non pris en charge : {document_type}")
    mime_type, required_files, label = _DOCUMENTS[document_type]
    filename = Path(upload.filename or "").name
    if Path(filename).suffix.lower() != f".{document_type}":
        raise HTTPException(
            status_code=400,
            detail=f"Seuls les fichiers {document_type.upper()} sont acceptés.",
        )
    if upload.content_type not in {None, mime_type, "application/octet-stream", "application/zip"}:
        raise HTTPException(
            status_code=400,
            detail=f"Le fichier transmis n’est pas un document {label} valide.",
        )

    with TemporaryDirectory(prefix="course-office-") as directory:
        temporary = Path(directory) / f"document.{document_type}"
        size = 0
        with temporary.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_COURSE_OFFICE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Le fichier {label} ne peut pas dépasser 50 Mio.",
                    )
                output.write(chunk)

        if size == 0:
            raise HTTPException(status_code=400, detail=f"Le fichier {label} est vide.")
        try:
            with zipfile.ZipFile(temporary) as archive:
                entries = archive.infolist()
                if (
                    len(entries) > 100_000
                    or sum(item.file_size for item in entries) > MAX_EXPANDED_OFFICE_SIZE
                ):
                    raise HTTPException(
                        status_code=413,
                        detail=f"Le contenu {label} décompressé dépasse 250 Mio.",
                    )
                if archive.testzip() is not None or not set(required_files).issubset(archive.namelist()):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Le fichier transmis n’est pas un document {label} valide.",
                    )
        except zipfile.BadZipFile as error:
            raise HTTPException(
                status_code=400,
                detail=f"Le fichier transmis n’est pas un document {label} valide.",
            ) from error

        key = course_office_key(course_id, document_type)
        await run_in_threadpool(put_file, key, temporary, mime_type)

    for sibling in ("pdf", "docx", "pptx", "xlsx"):
        if sibling != document_type:
            delete_object(f"courses/{UUID(course_id)}/source/document.{sibling}")
    return cached_object_path(key)

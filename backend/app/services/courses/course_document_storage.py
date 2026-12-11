from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID, uuid4
import zipfile

from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.services.storage.object_storage import (
    cached_object_path,
    delete_object,
    get_object,
    object_exists,
    put_file,
)

MAX_COURSE_DOCUMENT_SIZE = 50 * 1024 * 1024
MAX_EXPANDED_DOCUMENT_SIZE = 250 * 1024 * 1024

_DOCUMENTS = {
    "pdf": ("application/pdf", (), "PDF"),
    "docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ("[Content_Types].xml", "word/document.xml"),
        "Word",
    ),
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


def course_document_key(course_id: str, document_id: str, document_format: str) -> str:
    try:
        safe_course_id = str(UUID(course_id))
        safe_document_id = str(UUID(document_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Document de cours introuvable.") from error
    if document_format not in _DOCUMENTS:
        raise HTTPException(status_code=404, detail="Format de document introuvable.")
    return f"courses/{safe_course_id}/documents/{safe_document_id}/document.{document_format}"


def course_document_path(course_id: str, document_id: str, document_format: str) -> Path:
    return cached_object_path(course_document_key(course_id, document_id, document_format))


async def save_course_document(
    course_id: str,
    document_id: str,
    document_format: str,
    upload: UploadFile,
) -> str:
    if document_format not in _DOCUMENTS:
        raise HTTPException(status_code=400, detail="Format de document non pris en charge.")
    mime_type, required_files, label = _DOCUMENTS[document_format]
    filename = Path(upload.filename or "").name
    if Path(filename).suffix.lower() != f".{document_format}":
        raise HTTPException(status_code=400, detail=f"Le fichier doit être au format {document_format.upper()}.")
    if upload.content_type not in {None, mime_type, "application/octet-stream", "application/zip"}:
        raise HTTPException(status_code=400, detail=f"Le fichier transmis n’est pas un document {label} valide.")

    with TemporaryDirectory(prefix="course-document-") as directory:
        temporary = Path(directory) / f"document.{document_format}"
        size = 0
        with temporary.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_COURSE_DOCUMENT_SIZE:
                    raise HTTPException(status_code=413, detail="Un document ne peut pas dépasser 50 Mio.")
                output.write(chunk)

        if size == 0:
            raise HTTPException(status_code=400, detail="Le document est vide.")
        if document_format == "pdf":
            with temporary.open("rb") as source:
                if source.read(5) != b"%PDF-":
                    raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un PDF valide.")
        else:
            try:
                with zipfile.ZipFile(temporary) as archive:
                    entries = archive.infolist()
                    if (
                        len(entries) > 100_000
                        or sum(entry.file_size for entry in entries) > MAX_EXPANDED_DOCUMENT_SIZE
                    ):
                        raise HTTPException(status_code=413, detail="Le document décompressé dépasse 250 Mio.")
                    if archive.testzip() is not None or not set(required_files).issubset(archive.namelist()):
                        raise HTTPException(status_code=400, detail=f"Le fichier transmis n’est pas un document {label} valide.")
            except zipfile.BadZipFile as error:
                raise HTTPException(status_code=400, detail=f"Le fichier transmis n’est pas un document {label} valide.") from error

        key = course_document_key(course_id, document_id, document_format)
        await run_in_threadpool(put_file, key, temporary, mime_type)
    return cached_object_path(key)


def delete_course_document_file(course_id: str, document_id: str, document_format: str) -> None:
    delete_object(course_document_key(course_id, document_id, document_format))


def course_document_exists(course_id: str, document_id: str, document_format: str) -> bool:
    return object_exists(course_document_key(course_id, document_id, document_format))


def get_course_document(course_id: str, document_id: str, document_format: str) -> bytes | None:
    stored = get_object(course_document_key(course_id, document_id, document_format))
    return stored[0] if stored else None

from __future__ import annotations

import os
from pathlib import Path
from uuid import UUID, uuid4
import zipfile

from fastapi import HTTPException, UploadFile

COURSE_DOCUMENT_ROOT = Path(__file__).resolve().parents[2] / "storage" / "cours_documents"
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


def course_document_path(course_id: str, document_id: str, document_format: str) -> Path:
    try:
        safe_course_id = str(UUID(course_id))
        safe_document_id = str(UUID(document_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Document de cours introuvable.") from error
    if document_format not in _DOCUMENTS:
        raise HTTPException(status_code=404, detail="Format de document introuvable.")
    return COURSE_DOCUMENT_ROOT / safe_course_id / safe_document_id / f"document.{document_format}"


async def save_course_document(
    course_id: str,
    document_id: str,
    document_format: str,
    upload: UploadFile,
) -> Path:
    if document_format not in _DOCUMENTS:
        raise HTTPException(status_code=400, detail="Format de document non pris en charge.")
    mime_type, required_files, label = _DOCUMENTS[document_format]
    filename = Path(upload.filename or "").name
    if Path(filename).suffix.lower() != f".{document_format}":
        raise HTTPException(status_code=400, detail=f"Le fichier doit être au format {document_format.upper()}.")
    if upload.content_type not in {None, mime_type, "application/octet-stream", "application/zip"}:
        raise HTTPException(status_code=400, detail=f"Le fichier transmis n’est pas un document {label} valide.")

    destination = course_document_path(course_id, document_id, document_format)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".document-{uuid4().hex}.tmp")
    size = 0
    try:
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

        os.replace(temporary, destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    return destination


def delete_course_document_file(course_id: str, document_id: str, document_format: str) -> None:
    path = course_document_path(course_id, document_id, document_format)
    path.unlink(missing_ok=True)
    if path.parent.exists() and not any(path.parent.iterdir()):
        path.parent.rmdir()
    if path.parent.parent.exists() and not any(path.parent.parent.iterdir()):
        path.parent.parent.rmdir()

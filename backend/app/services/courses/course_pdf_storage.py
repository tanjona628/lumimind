from __future__ import annotations

import os
import shutil
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile

COURSE_PDF_ROOT = Path(__file__).resolve().parents[2] / "storage" / "ged" / "cours"
MAX_COURSE_PDF_SIZE = 20 * 1024 * 1024


def course_pdf_path(course_id: str) -> Path:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    return COURSE_PDF_ROOT / safe_course_id / "document.pdf"


async def save_course_pdf(course_id: str, upload: UploadFile) -> Path:
    filename = Path(upload.filename or "").name
    if Path(filename).suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Seuls les fichiers PDF peuvent être enregistrés.")
    if upload.content_type not in {"application/pdf", "application/octet-stream"}:
        raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un PDF.")

    destination = course_pdf_path(course_id)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".document-{uuid4().hex}.tmp")
    size = 0
    signature = bytearray()

    try:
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

        os.replace(temporary, destination)
        for extension in ("docx", "pptx", "xlsx"):
            destination.with_name(f"document.{extension}").unlink(missing_ok=True)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

    return destination


def delete_course_pdf(course_id: str) -> None:
    path = course_pdf_path(course_id)
    shutil.rmtree(path.parent, ignore_errors=True)

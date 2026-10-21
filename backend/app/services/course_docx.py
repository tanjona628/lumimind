from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID, uuid4

import pymupdf
from docx import Document
from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

DOCX_PREVIEW_ROOT = Path(__file__).resolve().parents[2] / "storage" / "media-temp" / "docx-previews"
COURSE_DOCUMENT_ROOT = Path(__file__).resolve().parents[2] / "storage" / "ged" / "cours"
MAX_DOCX_SIZE = 20 * 1024 * 1024
MAX_EXPANDED_DOCX_SIZE = 100 * 1024 * 1024
MAX_CONVERTED_PDF_SIZE = 40 * 1024 * 1024
MAX_DOCX_PAGES = 500
PREVIEW_TTL = timedelta(hours=2)


def _normalize(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value).casefold()
    return "".join(character for character in decomposed if character.isalnum())


def _libreoffice_command() -> str:
    configured = os.environ.get("LIBREOFFICE_BIN")
    command = configured or shutil.which("soffice") or shutil.which("libreoffice")
    if not command and os.name == "nt":
        for candidate in (
            Path(os.environ.get("PROGRAMFILES", "C:/Program Files")) / "LibreOffice/program/soffice.exe",
            Path(os.environ.get("PROGRAMFILES(X86)", "C:/Program Files (x86)")) / "LibreOffice/program/soffice.exe",
        ):
            if candidate.is_file():
                command = str(candidate)
                break
    if not command:
        raise HTTPException(
            status_code=503,
            detail="LibreOffice doit être installé pour convertir les fichiers DOCX en aperçu PDF.",
        )
    return command


def _convert_to_pdf(docx_path: Path, output_dir: Path) -> Path:
    command = _libreoffice_command()
    profile = output_dir / "libreoffice-profile"
    try:
        result = subprocess.run(
            [
                command,
                f"-env:UserInstallation={profile.as_uri()}",
                "--headless",
                "--convert-to",
                "pdf",
                "--outdir",
                str(output_dir),
                str(docx_path),
            ],
            capture_output=True,
            check=False,
            timeout=60,
        )
    except subprocess.TimeoutExpired as error:
        raise HTTPException(status_code=504, detail="La conversion DOCX dépasse le délai autorisé.") from error
    except OSError as error:
        raise HTTPException(status_code=503, detail="Impossible de démarrer LibreOffice.") from error

    pdf_path = output_dir / f"{docx_path.stem}.pdf"
    if result.returncode != 0 or not pdf_path.is_file():
        raise HTTPException(status_code=422, detail="LibreOffice n’a pas pu convertir ce fichier DOCX.")
    if pdf_path.stat().st_size > MAX_CONVERTED_PDF_SIZE:
        raise HTTPException(status_code=413, detail="Le PDF converti dépasse 40 Mio.")
    return pdf_path


async def _save_upload(upload: UploadFile, destination: Path) -> None:
    filename = Path(upload.filename or "document.docx").name
    if Path(filename).suffix.lower() != ".docx":
        raise HTTPException(status_code=400, detail="Seuls les fichiers DOCX sont acceptés.")
    size = 0
    with destination.open("wb") as output:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_DOCX_SIZE:
                raise HTTPException(status_code=413, detail="Le fichier DOCX ne peut pas dépasser 20 Mio.")
            output.write(chunk)
    if size == 0:
        raise HTTPException(status_code=400, detail="Le fichier DOCX est vide.")
    try:
        with zipfile.ZipFile(destination) as archive:
            if archive.testzip() is not None:
                raise HTTPException(status_code=400, detail="Le fichier DOCX est endommagé.")
            if sum(item.file_size for item in archive.infolist()) > MAX_EXPANDED_DOCX_SIZE:
                raise HTTPException(status_code=413, detail="Le contenu DOCX décompressé dépasse 100 Mio.")
            if "word/document.xml" not in archive.namelist():
                raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un DOCX valide.")
    except zipfile.BadZipFile as error:
        raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un DOCX valide.") from error


def _read_docx_sections(docx_path: Path, page_texts: list[str]) -> list[dict]:
    document = Document(docx_path)
    sections: list[dict] = []
    current: dict | None = None
    page_cursor = 0

    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if not text:
            continue
        style_name = paragraph.style.name if paragraph.style else ""
        match = re.search(r"(?:heading|titre)\s*(\d+)", style_name, re.IGNORECASE)
        if match:
            level = int(match.group(1))
            normalized_title = _normalize(text)
            matched_page = next(
                (
                    index
                    for index in range(page_cursor, len(page_texts))
                    if normalized_title and normalized_title in _normalize(page_texts[index])
                ),
                None,
            )
            if matched_page is not None:
                page_cursor = matched_page
            current = {
                "level": level,
                "title": text,
                "page": matched_page + 1 if matched_page is not None else None,
                "paragraphs": [],
            }
            sections.append(current)
        elif current is not None:
            current["paragraphs"].append(text)

    if not sections:
        return []

    min_level = min(section["level"] for section in sections)
    modules: list[dict] = []
    current_module: dict | None = None
    module_index = 0
    lesson_index = 0
    for section in sections:
        if section["level"] == min_level:
            module_index += 1
            lesson_index = 0
            current_module = {
                "code": f"{module_index:02d}",
                "titre": section["title"],
                "pagePdf": section["page"],
                "lecons": [],
                "paragraphs": list(section["paragraphs"]),
            }
            modules.append(current_module)
        elif current_module is not None and section["level"] == min_level + 1:
            lesson_index += 1
            current_module["lecons"].append(
                {
                    "code": f"{current_module['code']}.{lesson_index}",
                    "titre": section["title"],
                    "complete": False,
                    "contenu": "\n\n".join(section["paragraphs"]),
                    "pagePdf": section["page"],
                    "sousChapitres": [],
                }
            )
        elif current_module is not None:
            if current_module["lecons"]:
                lesson = current_module["lecons"][-1]
                lesson["contenu"] = "\n\n".join(
                    part
                    for part in (lesson["contenu"], section["title"], *section["paragraphs"])
                    if part
                )
            else:
                current_module["paragraphs"].extend([section["title"], *section["paragraphs"]])

    for module in modules:
        if not module["lecons"]:
            module["lecons"].append(
                {
                    "code": f"{module['code']}.1",
                    "titre": "Contenu",
                    "complete": False,
                    "contenu": "\n\n".join(module.pop("paragraphs")),
                    "pagePdf": module["pagePdf"],
                    "sousChapitres": [],
                }
            )
        else:
            if module["paragraphs"]:
                first_lesson = module["lecons"][0]
                first_lesson["contenu"] = "\n\n".join(
                    part
                    for part in (
                        "\n\n".join(module["paragraphs"]),
                        first_lesson["contenu"],
                    )
                    if part
                )
            module.pop("paragraphs", None)
    return modules


def _extract_docx(docx_path: Path, pdf_path: Path) -> dict:
    with pymupdf.open(pdf_path) as pdf:
        if pdf.page_count == 0 or pdf.page_count > MAX_DOCX_PAGES:
            raise HTTPException(status_code=422, detail="Le document doit contenir entre 1 et 500 pages.")
        page_texts = [page.get_text("text") for page in pdf]

    modules = _read_docx_sections(docx_path, page_texts)
    mode = "headings"
    if not modules:
        mode = "pages"
        modules = [
            {
                "code": "01",
                "titre": "Document",
                "pagePdf": 1,
                "lecons": [
                    {
                        "code": f"01.{page_number}",
                        "titre": f"Page {page_number}",
                        "complete": False,
                        "contenu": text.strip(),
                        "pagePdf": page_number,
                        "sousChapitres": [],
                    }
                    for page_number, text in enumerate(page_texts, start=1)
                ],
            }
        ]
    return {"modules": modules, "page_count": len(page_texts), "mode": mode}


def _cleanup_expired_previews() -> None:
    if not DOCX_PREVIEW_ROOT.exists():
        return
    expiry = datetime.now(timezone.utc) - PREVIEW_TTL
    for folder in DOCX_PREVIEW_ROOT.iterdir():
        try:
            if folder.is_dir() and datetime.fromtimestamp(folder.stat().st_mtime, timezone.utc) < expiry:
                shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            continue


async def create_docx_preview(upload: UploadFile) -> dict:
    DOCX_PREVIEW_ROOT.mkdir(parents=True, exist_ok=True)
    _cleanup_expired_previews()
    preview_id = str(uuid4())
    preview_dir = DOCX_PREVIEW_ROOT / preview_id
    preview_dir.mkdir()
    docx_path = preview_dir / "source.docx"
    try:
        await _save_upload(upload, docx_path)
        with tempfile.TemporaryDirectory(prefix="convert-", dir=preview_dir) as conversion_dir:
            pdf_path = await run_in_threadpool(_convert_to_pdf, docx_path, Path(conversion_dir))
            extraction = await run_in_threadpool(_extract_docx, docx_path, pdf_path)
            shutil.copy2(pdf_path, preview_dir / "preview.pdf")
        return {
            "preview_id": preview_id,
            "modules": extraction["modules"],
            "page_count": extraction["page_count"],
            "mode": extraction["mode"],
        }
    except Exception:
        shutil.rmtree(preview_dir, ignore_errors=True)
        raise


def docx_preview_path(preview_id: str) -> Path:
    try:
        safe_id = str(UUID(preview_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Aperçu DOCX introuvable.") from error
    path = DOCX_PREVIEW_ROOT / safe_id / "preview.pdf"
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Aperçu DOCX introuvable ou expiré.")
    return path


async def save_course_docx(course_id: str, upload: UploadFile) -> Path:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    course_dir = COURSE_DOCUMENT_ROOT / safe_course_id
    course_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="docx-", dir=course_dir) as temporary_dir:
        temp_dir = Path(temporary_dir)
        docx_path = temp_dir / "source.docx"
        await _save_upload(upload, docx_path)
        pdf_path = await run_in_threadpool(_convert_to_pdf, docx_path, temp_dir)
        os.replace(docx_path, course_dir / "document.docx")
        shutil.copy2(pdf_path, course_dir / "document.pdf")
    return course_dir / "document.pdf"
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import shutil
import tempfile
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

logger = logging.getLogger(__name__)

GED_PDF_CACHE_DIR = Path(
    os.getenv(
        "GED_PDF_CACHE_DIR",
        str(Path(__file__).resolve().parents[2] / "storage" / "ged" / "pdf-cache"),
    )
)
LIBREOFFICE_TIMEOUT_SECONDS = 120
MAX_CONVERTED_PDF_SIZE = 100 * 1024 * 1024
SUPPORTED_OFFICE_EXTENSIONS = {".docx", ".pptx", ".xlsx"}
CONVERSION_VERSION = b"libreoffice-pdf-v1"
_conversion_queue = asyncio.Lock()


class LibreOfficeUnavailableError(Exception):
    pass


class LibreOfficeConversionError(Exception):
    pass


def _cache_path(contenu: bytes, extension: str) -> Path:
    empreinte = hashlib.sha256(
        CONVERSION_VERSION + b"\0" + extension.encode("ascii") + b"\0" + contenu,
    ).hexdigest()
    return GED_PDF_CACHE_DIR / f"{empreinte}.pdf"


def _est_pdf_valide(chemin: Path) -> bool:
    try:
        with chemin.open("rb") as fichier:
            return fichier.read(5) == b"%PDF-"
    except FileNotFoundError:
        return False


async def convertir_document_office_en_pdf(contenu: bytes, extension: str) -> Path:
    extension = extension.lower()
    if extension not in SUPPORTED_OFFICE_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Ce format Office ne peut pas être converti.")

    cache = _cache_path(contenu, extension)
    if _est_pdf_valide(cache):
        return cache

    binaire_configure = os.getenv("LIBREOFFICE_BINARY", "soffice")
    binaire = shutil.which(binaire_configure) or (
        shutil.which("libreoffice") if binaire_configure == "soffice" else None
    )
    if not binaire:
        raise LibreOfficeUnavailableError(
            "LibreOffice n’est pas installé sur le serveur de conversion.",
        )

    GED_PDF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    async with _conversion_queue:
        if _est_pdf_valide(cache):
            return cache
        if cache.exists():
            cache.unlink()

        with tempfile.TemporaryDirectory(
            prefix="ged-pdf-",
            dir=GED_PDF_CACHE_DIR,
        ) as repertoire_temporaire:
            racine_temporaire = Path(repertoire_temporaire)
            source = racine_temporaire / f"document{extension}"
            sortie = racine_temporaire / "sortie"
            sortie.mkdir()
            source.write_bytes(contenu)
            profil = (racine_temporaire / "profil-libreoffice").as_uri()
            pdf_temporaire = sortie / "document.pdf"

            try:
                processus = await asyncio.create_subprocess_exec(
                    binaire,
                    "--headless",
                    "--nologo",
                    "--nodefault",
                    "--nolockcheck",
                    "--norestore",
                    f"-env:UserInstallation={profil}",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    str(sortie),
                    str(source),
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                try:
                    await asyncio.wait_for(
                        processus.communicate(),
                        timeout=LIBREOFFICE_TIMEOUT_SECONDS,
                    )
                except asyncio.TimeoutError as error:
                    processus.kill()
                    await processus.communicate()
                    raise LibreOfficeConversionError(
                        "La conversion du document a dépassé le délai autorisé.",
                    ) from error
                except asyncio.CancelledError:
                    processus.kill()
                    await processus.communicate()
                    raise
            except OSError as error:
                logger.exception("Impossible de démarrer LibreOffice.")
                raise LibreOfficeUnavailableError(
                    "LibreOffice n’a pas pu démarrer sur le serveur.",
                ) from error

            if processus.returncode != 0 or not _est_pdf_valide(pdf_temporaire):
                logger.warning(
                    "LibreOffice n’a pas produit de PDF valide (code de sortie %s).",
                    processus.returncode,
                )
                raise LibreOfficeConversionError(
                    "LibreOffice n’a pas pu convertir ce document.",
                )

            taille_pdf = pdf_temporaire.stat().st_size
            if taille_pdf > MAX_CONVERTED_PDF_SIZE:
                raise HTTPException(
                    status_code=413,
                    detail="Le PDF converti dépasse la taille maximale autorisée.",
                )

            fichier_cache_temporaire = GED_PDF_CACHE_DIR / f".{cache.stem}-{uuid4().hex}.tmp"
            try:
                shutil.copyfile(pdf_temporaire, fichier_cache_temporaire)
                os.replace(fichier_cache_temporaire, cache)
            finally:
                fichier_cache_temporaire.unlink(missing_ok=True)

    return cache

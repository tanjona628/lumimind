import hashlib
import re
from pathlib import Path

from fastapi import HTTPException, UploadFile

from app.routers.ged import config


def safe_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")
    return cleaned or "document"


def safe_folder_name(name: str) -> str:
    cleaned = re.sub(r"[^\w.-]+", "_", name, flags=re.UNICODE).strip("._ ")
    return cleaned.upper() or "PROCESSUS"


def safe_path_segment(name: str) -> str:
    cleaned = re.sub(r"[^\w.-]+", "_", name, flags=re.UNICODE).strip("._ ")
    return cleaned or "NON_RENSEIGNE"


def document_storage_path(
    process_name: str,
    version: int,
    filename: str,
    ligne_name: str | None = None,
    plan_name: str | None = None,
    fonction_name: str | None = None,
) -> Path:
    segments = [safe_folder_name(process_name)]
    if process_name.strip().casefold() == "production":
        levels = (ligne_name, plan_name, fonction_name)
        if any(not value or not value.strip() for value in levels):
            raise HTTPException(
                status_code=409,
                detail="La classification Production doit contenir une ligne, un plan et une fonction.",
            )
        segments.extend(safe_path_segment(value) for value in levels if value is not None)

    category = Path(filename).suffix.lower().lstrip(".").upper()
    folder = config.STORAGE_ROOT.joinpath(*segments, category)
    safe_name = safe_filename(filename)
    stem = f"v{version}_{Path(safe_name).stem}"
    extension = Path(safe_name).suffix
    destination = folder / f"{stem}{extension}"
    collision = 2
    while destination.exists():
        destination = folder / f"{stem}_{collision}{extension}"
        collision += 1
    return destination


def validate_upload(
    upload: UploadFile,
    allowed_extensions: set[str] | None = None,
) -> str:
    filename = safe_filename(upload.filename or "document")
    extension = Path(filename).suffix.lower()
    allowed_extensions = allowed_extensions or config.ALLOWED_EXTENSIONS
    if extension not in allowed_extensions:
        allowed = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=400,
            detail=(
                f"Extension '{extension or '(aucune)'}' non autorisée. "
                f"Formats acceptés : {allowed}."
            ),
        )
    return filename


async def save_upload(
    upload: UploadFile,
    destination: Path,
    max_size: int | None = None,
) -> tuple[int, str]:
    """Écrit le flux par blocs en calculant le SHA-256, sans jamais dépasser la limite."""
    limite = config.MAX_FILE_SIZE if max_size is None else max_size
    size = 0
    digest = hashlib.sha256()
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with destination.open("wb") as output:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > limite:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Le fichier dépasse la limite de {limite // (1024 * 1024)} Mo.",
                    )
                digest.update(chunk)
                output.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="Le fichier est vide.")
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    return size, digest.hexdigest()


def storage_path(relative_path: str) -> Path:
    """Résout un chemin stocké en refusant toute sortie du répertoire GED."""
    path = (config.STORAGE_ROOT.parent.parent / relative_path).resolve()
    if not path.is_relative_to(config.STORAGE_ROOT.resolve()):
        raise HTTPException(status_code=404, detail="Fichier GED introuvable.")
    return path

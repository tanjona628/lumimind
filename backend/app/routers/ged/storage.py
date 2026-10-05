import hashlib
import re
from pathlib import Path

from fastapi import HTTPException, UploadFile

from app.routers.ged import config


def safe_filename(filename: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name).strip("._")
    return cleaned or "document"


def validate_upload(upload: UploadFile) -> str:
    filename = safe_filename(upload.filename or "document")
    extension = Path(filename).suffix.lower()
    if extension not in config.ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(config.ALLOWED_EXTENSIONS))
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

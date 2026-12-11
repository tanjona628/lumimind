from __future__ import annotations

import argparse
import mimetypes
from pathlib import Path
from uuid import UUID

from app.services.storage.object_storage import object_exists, put_file

STORAGE_ROOT = Path(__file__).resolve().parents[1] / "storage"
COURSE_DOCUMENT_ROOT = STORAGE_ROOT / "cours_documents"
GED_COURSE_ROOT = STORAGE_ROOT / "ged" / "cours"
QUIZ_IMAGE_ROOT = STORAGE_ROOT / "quiz_option_images"
QUIZ_IMAGE_CONTENT_TYPES = {
    ".avif": "image/avif",
    ".bmp": "image/bmp",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
}


def _uuid(value: str, file_path: Path) -> str:
    try:
        return str(UUID(value))
    except ValueError as error:
        raise ValueError(f"Identifiant invalide dans le chemin local : {file_path}") from error


def _course_object_key(source_root: Path, file_path: Path) -> str:
    parts = file_path.relative_to(source_root).parts
    if source_root == COURSE_DOCUMENT_ROOT:
        if len(parts) != 3:
            raise ValueError(f"Chemin de document de cours inattendu : {file_path}")
        course_id = _uuid(parts[0], file_path)
        document_id = _uuid(parts[1], file_path)
        return f"courses/{course_id}/documents/{document_id}/{parts[2]}"

    if len(parts) == 2 and parts[1].startswith("document."):
        course_id = _uuid(parts[0], file_path)
        return f"courses/{course_id}/source/{parts[1]}"
    if len(parts) == 4 and parts[1] == "modules":
        course_id = _uuid(parts[0], file_path)
        module_id = _uuid(parts[2], file_path)
        return f"courses/{course_id}/modules/{module_id}/pages/{parts[3]}"
    raise ValueError(f"Chemin de cours GED inattendu : {file_path}")


def _upload_file(file_path: Path, key: str, dry_run: bool) -> bool:
    if object_exists(key):
        return False
    if not dry_run:
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        put_file(key, file_path, content_type)
    return True


def _migrate_legacy_files(dry_run: bool) -> int:
    migrated = 0
    for source_root in (COURSE_DOCUMENT_ROOT, GED_COURSE_ROOT):
        if not source_root.exists():
            continue
        for file_path in source_root.rglob("*"):
            if file_path.is_file():
                migrated += _upload_file(
                    file_path,
                    _course_object_key(source_root, file_path),
                    dry_run,
                )

    if QUIZ_IMAGE_ROOT.exists():
        for file_path in QUIZ_IMAGE_ROOT.iterdir():
            if not file_path.is_file():
                continue
            try:
                image_id = str(UUID(file_path.stem))
            except ValueError as error:
                raise ValueError(f"Nom d'image de quiz invalide : {file_path.name}") from error
            content_type = QUIZ_IMAGE_CONTENT_TYPES.get(file_path.suffix.lower())
            if not content_type:
                raise ValueError(f"Type d'image de quiz non reconnu : {file_path.name}")
            key = f"quizzes/option-images/{image_id}"
            if not object_exists(key):
                if not dry_run:
                    put_file(key, file_path, content_type)
                migrated += 1
    return migrated


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Copie les fichiers métier locaux vers le bucket MinIO configuré."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compte les fichiers à transférer sans écrire dans MinIO.",
    )
    args = parser.parse_args()
    migrated = _migrate_legacy_files(args.dry_run)
    action = "à transférer" if args.dry_run else "transféré(s)"
    print(f"{migrated} fichier(s) {action}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

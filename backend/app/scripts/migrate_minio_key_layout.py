from __future__ import annotations

import argparse
from uuid import UUID

from app.services.storage.object_storage import list_object_keys, move_object

LEGACY_PREFIXES = (
    "course-documents/",
    "legacy-courses/",
    "quiz-option-images/",
)


def _safe_uuid(value: str, source_key: str) -> str:
    try:
        return str(UUID(value))
    except ValueError as error:
        raise ValueError(f"Identifiant UUID invalide dans la clé MinIO : {source_key}") from error


def destination_key(source_key: str) -> str:
    parts = source_key.split("/")
    if parts[0] == "course-documents" and len(parts) == 4:
        course_id = _safe_uuid(parts[1], source_key)
        document_id = _safe_uuid(parts[2], source_key)
        return f"courses/{course_id}/documents/{document_id}/{parts[3]}"

    if parts[0] == "legacy-courses" and len(parts) == 3 and parts[2].startswith("document."):
        course_id = _safe_uuid(parts[1], source_key)
        return f"courses/{course_id}/source/{parts[2]}"

    if parts[0] == "legacy-courses" and len(parts) == 5 and parts[2] == "modules":
        course_id = _safe_uuid(parts[1], source_key)
        module_id = _safe_uuid(parts[3], source_key)
        return f"courses/{course_id}/modules/{module_id}/pages/{parts[4]}"

    if parts[0] == "quiz-option-images" and len(parts) == 2:
        image_id = _safe_uuid(parts[1], source_key)
        return f"quizzes/option-images/{image_id}"

    raise ValueError(f"Clé MinIO héritée non reconnue : {source_key}")


def migrate(dry_run: bool = False) -> int:
    moved = 0
    for prefix in LEGACY_PREFIXES:
        for source_key in list_object_keys(prefix):
            target_key = destination_key(source_key)
            if not dry_run:
                move_object(source_key, target_key)
            moved += 1
    return moved


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Déplace les objets MinIO vers les préfixes standardisés."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compte les objets à déplacer sans modifier le bucket.",
    )
    args = parser.parse_args()
    moved = migrate(args.dry_run)
    action = "à déplacer" if args.dry_run else "déplacé(s)"
    print(f"{moved} objet(s) {action}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

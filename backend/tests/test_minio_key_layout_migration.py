from uuid import uuid4

import pytest

from app.scripts import migrate_local_storage_to_minio
from app.scripts.migrate_minio_key_layout import destination_key, migrate
from app.services.storage import object_storage


def test_destination_key_standardizes_all_legacy_prefixes():
    course_id = str(uuid4())
    document_id = str(uuid4())
    module_id = str(uuid4())
    image_id = str(uuid4())

    assert destination_key(
        f"course-documents/{course_id}/{document_id}/document.pdf"
    ) == f"courses/{course_id}/documents/{document_id}/document.pdf"
    assert destination_key(
        f"legacy-courses/{course_id}/document.docx"
    ) == f"courses/{course_id}/source/document.docx"
    assert destination_key(
        f"legacy-courses/{course_id}/modules/{module_id}/1.webp"
    ) == f"courses/{course_id}/modules/{module_id}/pages/1.webp"
    assert destination_key(
        f"quiz-option-images/{image_id}"
    ) == f"quizzes/option-images/{image_id}"


def test_minio_key_migration_moves_objects_after_copy_verification():
    course_id = str(uuid4())
    document_id = str(uuid4())
    source_key = f"course-documents/{course_id}/{document_id}/document.pdf"
    destination = f"courses/{course_id}/documents/{document_id}/document.pdf"
    object_storage.put_bytes(source_key, b"%PDF-1.7 data", "application/pdf")

    assert migrate() == 1

    assert not object_storage.object_exists(source_key)
    assert object_storage.get_object(destination) == (b"%PDF-1.7 data", "application/pdf")


def test_minio_key_migration_keeps_source_if_existing_destination_differs():
    source_key = f"legacy-courses/{uuid4()}/document.pdf"
    destination = destination_key(source_key)
    object_storage.put_bytes(source_key, b"source", "application/pdf")
    object_storage.put_bytes(destination, b"different destination", "application/pdf")

    with pytest.raises(RuntimeError, match="n'a pas été vérifiée"):
        object_storage.move_object(source_key, destination)

    assert object_storage.object_exists(source_key)
    assert object_storage.get_object(destination) == (
        b"different destination",
        "application/pdf",
    )


def test_local_storage_migration_maps_files_to_standardized_keys(tmp_path, monkeypatch):
    course_id = str(uuid4())
    document_id = str(uuid4())
    module_id = str(uuid4())
    document_root = tmp_path / "cours_documents"
    ged_root = tmp_path / "ged" / "cours"
    monkeypatch.setattr(migrate_local_storage_to_minio, "COURSE_DOCUMENT_ROOT", document_root)
    monkeypatch.setattr(migrate_local_storage_to_minio, "GED_COURSE_ROOT", ged_root)

    assert migrate_local_storage_to_minio._course_object_key(
        document_root,
        document_root / course_id / document_id / "document.pdf",
    ) == f"courses/{course_id}/documents/{document_id}/document.pdf"
    assert migrate_local_storage_to_minio._course_object_key(
        ged_root,
        ged_root / course_id / "document.docx",
    ) == f"courses/{course_id}/source/document.docx"
    assert migrate_local_storage_to_minio._course_object_key(
        ged_root,
        ged_root / course_id / "modules" / module_id / "1.webp",
    ) == f"courses/{course_id}/modules/{module_id}/pages/1.webp"

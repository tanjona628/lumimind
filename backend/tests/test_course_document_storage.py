import asyncio
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi import HTTPException, UploadFile

from app.services.courses import course_document_storage
from app.services.storage import object_storage


def test_cached_object_path_downloads_an_existing_minio_object():
    key = f"courses/{uuid4()}/documents/{uuid4()}/document.pdf"
    object_storage._client().put_object(
        Bucket="test-bucket",
        Key=key,
        Body=b"%PDF-1.7 stored in MinIO",
        ContentType="application/pdf",
    )

    cached_path = object_storage.cached_object_path(key)

    assert cached_path.read_bytes() == b"%PDF-1.7 stored in MinIO"


def test_save_course_document_keeps_same_format_documents_separate():
    course_id = str(uuid4())
    first_id = str(uuid4())
    second_id = str(uuid4())

    first = asyncio.run(
        course_document_storage.save_course_document(
            course_id,
            first_id,
            "pdf",
            UploadFile(filename="first.pdf", file=BytesIO(b"%PDF-1.7 first")),
        )
    )
    second = asyncio.run(
        course_document_storage.save_course_document(
            course_id,
            second_id,
            "pdf",
            UploadFile(filename="second.pdf", file=BytesIO(b"%PDF-1.7 second")),
        )
    )

    assert first != second
    assert first.read_bytes() == b"%PDF-1.7 first"
    assert second.read_bytes() == b"%PDF-1.7 second"


def test_save_course_document_rejects_invalid_pdf():
    course_id = str(uuid4())
    document_id = str(uuid4())

    with pytest.raises(HTTPException) as error:
        asyncio.run(
            course_document_storage.save_course_document(
                course_id,
                document_id,
                "pdf",
                UploadFile(filename="invalid.pdf", file=BytesIO(b"not a PDF")),
            )
        )

    assert error.value.status_code == 400
    assert not course_document_storage.course_document_exists(course_id, document_id, "pdf")

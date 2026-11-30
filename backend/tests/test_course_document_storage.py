import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import HTTPException, UploadFile

from app.services.courses import course_document_storage


def test_save_course_document_keeps_same_format_documents_separate(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(course_document_storage, "COURSE_DOCUMENT_ROOT", tmp_path / "documents")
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


def test_save_course_document_rejects_invalid_pdf(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(course_document_storage, "COURSE_DOCUMENT_ROOT", tmp_path / "documents")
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
    assert not list((tmp_path / "documents").rglob("*.tmp"))

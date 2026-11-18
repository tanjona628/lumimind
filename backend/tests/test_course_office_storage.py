import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4
import zipfile

import pytest
from fastapi import HTTPException, UploadFile

from app.services.courses import course_office_storage


def _office_archive(required_file: str) -> bytes:
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr(required_file, "<document/>")
    return buffer.getvalue()


@pytest.mark.parametrize(
    ("document_type", "required_file"),
    [("pptx", "ppt/presentation.xml"), ("xlsx", "xl/workbook.xml")],
)
def test_save_office_document_validates_and_replaces_other_course_documents(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    document_type: str,
    required_file: str,
):
    root = tmp_path / "courses"
    monkeypatch.setattr(course_office_storage, "COURSE_OFFICE_ROOT", root)
    course_id = str(uuid4())
    destination = course_office_storage.course_office_path(course_id, document_type)
    destination.parent.mkdir(parents=True)
    for extension in ("pdf", "docx", "pptx", "xlsx"):
        destination.with_name(f"document.{extension}").write_bytes(b"old")
    upload = UploadFile(
        filename=f"course.{document_type}",
        file=BytesIO(_office_archive(required_file)),
    )

    saved_path = asyncio.run(
        course_office_storage.save_course_office_document(course_id, upload, document_type)
    )

    assert saved_path == destination
    assert zipfile.is_zipfile(saved_path)
    for extension in ("pdf", "docx", "pptx", "xlsx"):
        assert destination.with_name(f"document.{extension}").exists() is (extension == document_type)


def test_save_office_document_rejects_a_zip_without_an_office_workbook(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(course_office_storage, "COURSE_OFFICE_ROOT", tmp_path / "courses")
    invalid_zip = BytesIO()
    with zipfile.ZipFile(invalid_zip, "w") as archive:
        archive.writestr("not-a-workbook.xml", "<document/>")
    upload = UploadFile(filename="course.xlsx", file=BytesIO(invalid_zip.getvalue()))

    with pytest.raises(HTTPException) as error:
        asyncio.run(course_office_storage.save_course_office_document(str(uuid4()), upload, "xlsx"))

    assert error.value.status_code == 400

import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4
import zipfile

import pytest
from fastapi import HTTPException, UploadFile

from app.services.courses import course_office_storage
from app.services.storage import object_storage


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
    document_type: str,
    required_file: str,
):
    course_id = str(uuid4())
    for extension in ("pdf", "docx", "pptx", "xlsx"):
        object_storage.put_bytes(
            f"courses/{course_id}/source/document.{extension}",
            b"old",
            "application/octet-stream",
        )
    upload = UploadFile(
        filename=f"course.{document_type}",
        file=BytesIO(_office_archive(required_file)),
    )

    saved_path = asyncio.run(
        course_office_storage.save_course_office_document(course_id, upload, document_type)
    )

    stored_path = course_office_storage.course_office_path(course_id, document_type)
    assert saved_path == stored_path
    assert zipfile.is_zipfile(stored_path)
    for extension in ("pdf", "docx", "pptx", "xlsx"):
        assert object_storage.object_exists(
            f"courses/{course_id}/source/document.{extension}"
        ) is (
            extension == document_type
        )


def test_save_office_document_rejects_a_zip_without_an_office_workbook(
):
    invalid_zip = BytesIO()
    with zipfile.ZipFile(invalid_zip, "w") as archive:
        archive.writestr("not-a-workbook.xml", "<document/>")
    upload = UploadFile(filename="course.xlsx", file=BytesIO(invalid_zip.getvalue()))

    with pytest.raises(HTTPException) as error:
        asyncio.run(course_office_storage.save_course_office_document(str(uuid4()), upload, "xlsx"))

    assert error.value.status_code == 400

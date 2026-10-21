from __future__ import annotations

import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pymupdf
from docx import Document
from fastapi import UploadFile

from app.services import course_docx


def _create_pdf(path: Path, page_texts: list[str]) -> None:
    pdf = pymupdf.open()
    for text in page_texts:
        page = pdf.new_page()
        page.insert_text((72, 72), text)
    pdf.save(path)
    pdf.close()


def _create_docx(path: Path, sections: list[tuple[str, str]]) -> None:
    document = Document()
    for style, text in sections:
        document.add_paragraph(text, style=style)
    document.save(path)


def test_extract_docx_headings_and_page_numbers(tmp_path: Path):
    docx_path = tmp_path / "course.docx"
    pdf_path = tmp_path / "course.pdf"
    _create_docx(
        docx_path,
        [
            ("Heading 1", "Module sécurité"),
            ("Normal", "Introduction au module."),
            ("Heading 2", "Équipement de protection"),
            ("Normal", "Portez les équipements requis."),
            ("Heading 2", "Consignation"),
            ("Normal", "Isolez la machine avant intervention."),
        ],
    )
    _create_pdf(pdf_path, ["Module sécurité Introduction", "Équipement de protection", "Consignation"])

    extraction = course_docx._extract_docx(docx_path, pdf_path)

    assert extraction["mode"] == "headings"
    module = extraction["modules"][0]
    assert module["titre"] == "Module sécurité"
    assert module["lecons"][0]["titre"] == "Équipement de protection"
    assert module["lecons"][0]["pagePdf"] == 2
    assert "Introduction au module." in module["lecons"][0]["contenu"]
    assert module["lecons"][1]["pagePdf"] == 3


def test_extract_plain_docx_uses_one_lesson_per_pdf_page(tmp_path: Path):
    docx_path = tmp_path / "plain.docx"
    pdf_path = tmp_path / "plain.pdf"
    _create_docx(docx_path, [("Normal", "Texte simple sans titres.")])
    _create_pdf(pdf_path, ["Première page", "Deuxième page"])

    extraction = course_docx._extract_docx(docx_path, pdf_path)

    assert extraction["mode"] == "pages"
    assert [lesson["titre"] for lesson in extraction["modules"][0]["lecons"]] == [
        "Page 1",
        "Page 2",
    ]
    assert extraction["modules"][0]["lecons"][1]["contenu"] == "Deuxième page"


def test_create_docx_preview_returns_pdf_and_extracted_structure(tmp_path: Path, monkeypatch):
    docx_buffer = BytesIO()
    document = Document()
    document.add_paragraph("Flat text", style="Normal")
    document.save(docx_buffer)
    docx_bytes = docx_buffer.getvalue()
    monkeypatch.setattr(course_docx, "DOCX_PREVIEW_ROOT", tmp_path / "previews")

    def fake_convert(docx_path: Path, output_dir: Path) -> Path:
        pdf_path = output_dir / f"{docx_path.stem}.pdf"
        _create_pdf(pdf_path, ["First page", "Second page"])
        return pdf_path

    monkeypatch.setattr(course_docx, "_convert_to_pdf", fake_convert)
    upload = UploadFile(filename="plain.docx", file=BytesIO(docx_bytes))

    result = asyncio.run(course_docx.create_docx_preview(upload))

    assert result["mode"] == "pages"
    assert result["page_count"] == 2
    assert course_docx.docx_preview_path(result["preview_id"]).is_file()


def test_save_course_docx_keeps_original_and_converted_pdf(tmp_path: Path, monkeypatch):
    docx_buffer = BytesIO()
    document = Document()
    document.add_paragraph("Course content", style="Normal")
    document.save(docx_buffer)
    docx_bytes = docx_buffer.getvalue()
    monkeypatch.setattr(course_docx, "COURSE_DOCUMENT_ROOT", tmp_path / "courses")

    def fake_convert(_docx_path: Path, output_dir: Path) -> Path:
        pdf_path = output_dir / "source.pdf"
        _create_pdf(pdf_path, ["Course content"])
        return pdf_path

    monkeypatch.setattr(course_docx, "_convert_to_pdf", fake_convert)
    course_id = str(uuid4())
    upload = UploadFile(filename="course.docx", file=BytesIO(docx_bytes))

    pdf_path = asyncio.run(course_docx.save_course_docx(course_id, upload))

    assert pdf_path.is_file()
    assert pdf_path.read_bytes().startswith(b"%PDF-")
    assert (pdf_path.parent / "document.docx").is_file()

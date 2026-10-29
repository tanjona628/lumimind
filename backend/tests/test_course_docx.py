from __future__ import annotations

import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from fastapi import UploadFile
import pymupdf

from app.services import course_docx


def _create_docx(path: Path, sections: list[tuple[str, str]], page_breaks: set[int] | None = None) -> None:
    document = Document()
    for index, (style, text) in enumerate(sections):
        if page_breaks and index in page_breaks:
            document.add_page_break()
        document.add_paragraph(text, style=style)
    document.save(path)


def test_extract_docx_headings_and_estimated_page_numbers(tmp_path: Path):
    docx_path = tmp_path / "course.docx"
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
        page_breaks={2, 4},
    )

    extraction = course_docx._extract_docx(docx_path)

    assert extraction["mode"] == "headings"
    assert extraction["page_number_source"] == "page_breaks"
    assert extraction["estimated_page_count"] == 3
    module = extraction["modules"][0]
    assert module["titre"] == "Module sécurité"
    assert module["lecons"][0]["titre"] == "Équipement de protection"
    assert module["lecons"][0]["pagePdf"] == 2
    assert "Introduction au module." in module["lecons"][0]["contenu"]
    assert module["lecons"][1]["pagePdf"] == 3


def test_extract_docx_preserves_editable_text_formatting_lists_and_tables(tmp_path: Path):
    docx_path = tmp_path / "formatted-course.docx"
    document = Document()
    document.add_paragraph("Module", style="Heading 1")
    introduction = document.add_paragraph()
    introduction.alignment = WD_ALIGN_PARAGRAPH.CENTER
    introduction.add_run("Texte centré et ").bold = True
    introduction.add_run("italique").italic = True
    document.add_paragraph("Chapitre", style="Heading 2")
    paragraph = document.add_paragraph()
    paragraph.add_run("Important").underline = True
    document.add_paragraph("Première étape", style="List Bullet")
    document.add_paragraph("Deuxième étape", style="List Bullet")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Risque"
    table.cell(0, 1).text = "Mesure"
    document.save(docx_path)

    content = course_docx._extract_docx(docx_path)["modules"][0]["lecons"][0]["contenu"]

    assert 'text-align:center' in content
    assert '<strong>Texte centré et </strong>' in content
    assert '<em>italique</em>' in content
    assert '<u>Important</u>' in content
    assert "<ul>" in content and "</ul>" in content
    assert "<li>Première étape</li>" in content
    assert "<li>Deuxième étape</li>" in content
    assert '<table><tbody><tr><td>Risque</td><td>Mesure</td></tr></tbody></table>' in content


def test_extract_docx_prefers_cached_toc_page_numbers(tmp_path: Path):
    docx_path = tmp_path / "course-with-toc.docx"
    document = Document()
    toc_style = document.styles.add_style("TOC 1", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("1 Module sécurité\t7", style=toc_style)
    toc_level_two = document.styles.add_style("TOC 2", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("1.1 Équipement de protection\t12", style=toc_level_two)
    document.add_page_break()
    document.add_paragraph("Module sécurité", style="Heading 1")
    document.add_paragraph("Équipement de protection", style="Heading 2")
    document.add_paragraph("Consignation", style="Heading 2")
    document.save(docx_path)

    extraction = course_docx._extract_docx(docx_path)
    module = extraction["modules"][0]

    assert extraction["page_number_source"] == "mixed"
    assert module["pagePdf"] == 7
    assert module["lecons"][0]["pagePdf"] == 12
    assert module["lecons"][1]["pagePdf"] == 2


def test_extract_docx_uses_toc_as_structure_when_heading_styles_are_missing(tmp_path: Path):
    docx_path = tmp_path / "toc-only.docx"
    document = Document()
    toc_style = document.styles.add_style("TOC 1", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("Module sécurité\t4", style=toc_style)
    toc_level_two = document.styles.add_style("TOC 2", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("Consignation\t9", style=toc_level_two)
    document.add_paragraph("Contenu sans styles de titre.")
    document.save(docx_path)

    extraction = course_docx._extract_docx(docx_path)
    module = extraction["modules"][0]

    assert extraction["mode"] == "headings"
    assert extraction["page_number_source"] == "table_of_contents"
    assert module["titre"] == "Module sécurité"
    assert module["pagePdf"] == 4
    assert module["lecons"][0]["titre"] == "Consignation"
    assert module["lecons"][0]["pagePdf"] == 9


def test_extract_plain_docx_uses_estimated_pages_from_page_breaks(tmp_path: Path):
    docx_path = tmp_path / "plain.docx"
    _create_docx(
        docx_path,
        [("Normal", "Première page"), ("Normal", "Deuxième page")],
        page_breaks={1},
    )

    extraction = course_docx._extract_docx(docx_path)
    lessons = extraction["modules"][0]["lecons"]

    assert extraction["mode"] == "pages"
    assert extraction["page_number_source"] == "page_breaks"
    assert extraction["estimated_page_count"] == 2
    assert [lesson["titre"] for lesson in lessons] == ["Page 1", "Page 2"]
    assert lessons[0]["contenu"] == "<p>Première page</p>"
    assert lessons[1]["contenu"] == "<p>Deuxième page</p>"


def test_extract_course_module_content_matches_heading_and_includes_tables(tmp_path: Path):
    docx_path = tmp_path / "course.docx"
    document = Document()
    document.add_paragraph("Module sécurité", style="Heading 1")
    document.add_paragraph("Introduction au module.", style="Normal")
    document.add_paragraph("Équipements", style="Heading 2")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Risque"
    table.cell(0, 1).text = "Mesure"
    document.save(docx_path)

    sources = course_docx.extract_course_docx_module_content(
        docx_path,
        ["Module sécurité"],
        1,
    )

    assert sources is not None
    assert sources[0]["type"] == "docx_module"
    assert sources[1]["titre"] == "Équipements"
    assert "Introduction au module." in (sources[1]["contenu_texte"] or "")
    assert "<td>Risque</td><td>Mesure</td>" in (sources[1]["contenu_texte"] or "")


def test_extract_course_module_content_does_not_return_an_unmatched_module(tmp_path: Path):
    docx_path = tmp_path / "course.docx"
    _create_docx(
        docx_path,
        [("Heading 1", "Module sécurité"), ("Normal", "Contenu sécurité.")],
    )

    assert course_docx.extract_course_docx_module_content(
        docx_path,
        ["Module intervention"],
        2,
    ) is None


def test_extract_course_module_images_only_returns_images_from_the_selected_module(tmp_path: Path):
    image_path = tmp_path / "illustration.png"
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
    pixmap.clear_with(255)
    image_path.write_bytes(pixmap.tobytes("png"))

    docx_path = tmp_path / "illustrated-course.docx"
    document = Document()
    document.add_paragraph("Module sécurité", style="Heading 1")
    document.add_paragraph("Schéma de sécurité").add_run().add_picture(str(image_path))
    document.add_paragraph("Module intervention", style="Heading 1")
    document.add_paragraph("Illustration distincte").add_run().add_picture(str(image_path))
    document.save(docx_path)

    images = course_docx.extract_course_docx_module_images(
        docx_path,
        ["Module sécurité"],
        1,
    )

    assert len(images) == 1
    assert images[0]["type"] == "docx_image"
    assert images[0]["titre"] == "Illustration 1 · Module sécurité"
    assert len(str(images[0]["image_base64"])) > 20


def test_extract_course_images_uses_the_single_module_fallback_without_heading_styles(tmp_path: Path):
    image_path = tmp_path / "illustration.png"
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 8, 8), False)
    pixmap.clear_with(255)
    image_path.write_bytes(pixmap.tobytes("png"))

    docx_path = tmp_path / "plain-illustrated-course.docx"
    document = Document()
    document.add_paragraph("Contenu du document").add_run().add_picture(str(image_path))
    document.save(docx_path)

    images = course_docx.extract_course_docx_module_images(
        docx_path,
        ["Module du cours"],
        1,
    )

    assert len(images) == 1
    assert images[0]["type"] == "docx_image"


def test_create_docx_preview_extracts_without_generating_a_pdf():
    docx_buffer = BytesIO()
    document = Document()
    document.add_paragraph("Flat text", style="Normal")
    document.save(docx_buffer)
    upload = UploadFile(filename="plain.docx", file=BytesIO(docx_buffer.getvalue()))

    result = asyncio.run(course_docx.create_docx_preview(upload))

    assert result["mode"] == "pages"
    assert result["estimated_page_count"] == 1
    assert result["modules"][0]["lecons"][0]["contenu"] == "<p>Flat text</p>"
    assert "preview_id" not in result


def test_save_course_docx_keeps_original_without_converting_to_pdf(tmp_path: Path, monkeypatch):
    docx_buffer = BytesIO()
    document = Document()
    document.add_paragraph("Course content")
    document.save(docx_buffer)
    monkeypatch.setattr(course_docx, "COURSE_DOCUMENT_ROOT", tmp_path / "courses")

    course_id = str(uuid4())
    destination = course_docx.course_docx_path(course_id)
    destination.parent.mkdir(parents=True)
    destination.with_name("document.pdf").write_bytes(b"legacy PDF")
    upload = UploadFile(filename="course.docx", file=BytesIO(docx_buffer.getvalue()))

    docx_path = asyncio.run(course_docx.save_course_docx(course_id, upload))

    assert docx_path.is_file()
    assert Document(docx_path).paragraphs[0].text == "Course content"
    assert not destination.with_name("document.pdf").exists()

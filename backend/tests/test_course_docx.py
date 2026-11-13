from __future__ import annotations

import asyncio
from io import BytesIO
from pathlib import Path
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile
from xml.etree import ElementTree

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from fastapi import UploadFile
import pymupdf

from app.services.courses import course_docx

_EXTENDED_PROPERTIES_NS = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"


def _create_docx(path: Path, sections: list[tuple[str, str]], page_breaks: set[int] | None = None) -> None:
    document = Document()
    for index, (style, text) in enumerate(sections):
        if page_breaks and index in page_breaks:
            document.add_page_break()
        document.add_paragraph(text, style=style)
    document.save(path)


def _set_cached_docx_page_count(path: Path, page_count: int) -> None:
    temporary_path = path.with_suffix(".updated.docx")
    with ZipFile(path) as source:
        contents = {name: source.read(name) for name in source.namelist()}
    properties = ElementTree.fromstring(contents["docProps/app.xml"])
    pages = properties.find(f"{{{_EXTENDED_PROPERTIES_NS}}}Pages")
    if pages is None:
        pages = ElementTree.SubElement(properties, f"{{{_EXTENDED_PROPERTIES_NS}}}Pages")
    pages.text = str(page_count)
    contents["docProps/app.xml"] = ElementTree.tostring(
        properties,
        encoding="utf-8",
        xml_declaration=True,
    )
    with ZipFile(temporary_path, "w", ZIP_DEFLATED) as destination:
        for name, content in contents.items():
            destination.writestr(name, content)
    temporary_path.replace(path)


def test_extract_docx_imports_pages_using_their_heading_titles(tmp_path: Path):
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

    assert extraction["mode"] == "pages"
    assert extraction["page_number_source"] == "page_breaks"
    assert extraction["estimated_page_count"] == 3
    lessons = extraction["modules"][0]["lecons"]
    assert [lesson["titre"] for lesson in lessons] == [
        "Module sécurité",
        "Équipement de protection",
        "Consignation",
    ]
    assert [lesson["pagePdf"] for lesson in lessons] == [1, 2, 3]
    assert "Introduction au module." in lessons[0]["contenu"]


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


def test_extract_docx_does_not_use_table_of_contents_for_page_titles(tmp_path: Path):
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
    lessons = extraction["modules"][0]["lecons"]

    assert extraction["mode"] == "pages"
    assert extraction["page_number_source"] == "page_breaks"
    assert [lesson["titre"] for lesson in lessons] == ["Page 1", "Module sécurité"]
    assert [lesson["pagePdf"] for lesson in lessons] == [1, 2]
    assert "Module sécurité" in lessons[0]["contenu"]
    assert "Équipement de protection" in lessons[0]["contenu"]
    assert "Consignation" in lessons[1]["contenu"]


def test_extract_docx_imports_toc_only_documents_as_pages(tmp_path: Path):
    docx_path = tmp_path / "toc-only.docx"
    document = Document()
    toc_style = document.styles.add_style("TOC 1", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("Module sécurité\t4", style=toc_style)
    toc_level_two = document.styles.add_style("TOC 2", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("Consignation\t9", style=toc_level_two)
    document.add_paragraph("Contenu sans styles de titre.")
    document.save(docx_path)

    extraction = course_docx._extract_docx(docx_path)
    lesson = extraction["modules"][0]["lecons"][0]

    assert extraction["mode"] == "pages"
    assert extraction["page_number_source"] == "page_breaks"
    assert lesson["titre"] == "Page 1"
    assert lesson["pagePdf"] == 1
    assert "Module sécurité" in lesson["contenu"]
    assert "Consignation" in lesson["contenu"]


def test_extract_docx_uses_page_heading_without_parsing_incomplete_toc(tmp_path: Path):
    docx_path = tmp_path / "course-with-incomplete-toc.docx"
    document = Document()
    toc_style = document.styles.add_style("TOC 1", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("Module sécurité — page inconnue", style=toc_style)
    document.add_paragraph("Module sécurité", style="Heading 1")
    document.add_paragraph("Contenu de la première page.")
    document.add_page_break()
    document.add_paragraph("Consignation", style="Heading 1")
    document.add_paragraph("Contenu de la deuxième page.")
    document.save(docx_path)

    extraction = course_docx._extract_docx(docx_path)
    lessons = extraction["modules"][0]["lecons"]

    assert extraction["mode"] == "pages"
    assert extraction["page_number_source"] == "page_breaks"
    assert [lesson["titre"] for lesson in lessons] == ["Module sécurité", "Consignation"]
    assert "Module sécurité — page inconnue" in lessons[0]["contenu"]
    assert "Contenu de la première page." in lessons[0]["contenu"]
    assert "Contenu de la deuxième page." in lessons[1]["contenu"]


def test_extract_docx_uses_cached_word_page_count_and_creates_page_lessons(tmp_path: Path):
    docx_path = tmp_path / "course-with-word-pagination.docx"
    document = Document()
    for page in range(1, 66):
        document.add_paragraph(f"Titre de la page {page}", style="Heading 1")
        document.add_paragraph(f"Contenu pédagogique de la page {page}.")
    document.save(docx_path)
    _set_cached_docx_page_count(docx_path, 65)

    extraction = course_docx._extract_docx(docx_path)
    lessons = extraction["modules"][0]["lecons"]

    assert extraction["estimated_page_count"] == 65
    assert extraction["page_number_source"] == "document_properties"
    assert len(lessons) == 65
    assert [lesson["pagePdf"] for lesson in lessons] == list(range(1, 66))
    assert lessons[0]["titre"] == "Titre de la page 1"
    assert lessons[-1]["titre"] == "Titre de la page 65"
    assert "Contenu pédagogique de la page 65." in lessons[-1]["contenu"]


def test_extract_docx_estimates_multiple_pages_when_word_page_count_is_missing(tmp_path: Path):
    docx_path = tmp_path / "course-without-word-pagination.docx"
    document = Document()
    for _ in range(8):
        document.add_paragraph(" ".join(["contenu"] * 100))
    document.save(docx_path)

    extraction = course_docx._extract_docx(docx_path)

    assert extraction["estimated_page_count"] == 2
    assert extraction["page_number_source"] == "content_estimate"
    assert len(extraction["modules"][0]["lecons"]) == 2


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

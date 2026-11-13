from __future__ import annotations

import base64
from dataclasses import dataclass
from html import escape
import os
import re
import tempfile
import unicodedata
import zipfile
from math import ceil
from pathlib import Path
from uuid import UUID
from xml.etree import ElementTree

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

COURSE_DOCUMENT_ROOT = Path(__file__).resolve().parents[2] / "storage" / "ged" / "cours"
MAX_DOCX_SIZE = 20 * 1024 * 1024
MAX_EXPANDED_DOCX_SIZE = 100 * 1024 * 1024
MAX_DOCX_PAGES = 500
ESTIMATED_WORDS_PER_PAGE = 400


@dataclass(frozen=True)
class _DocxBlock:
    text: str
    page: int
    style_name: str
    html: str
    list_type: str | None = None


def _normalize(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value).casefold()
    return "".join(character for character in decomposed if character.isalnum())


async def _save_upload(upload: UploadFile, destination: Path) -> None:
    filename = Path(upload.filename or "document.docx").name
    if Path(filename).suffix.lower() != ".docx":
        raise HTTPException(status_code=400, detail="Seuls les fichiers DOCX sont acceptés.")
    size = 0
    with destination.open("wb") as output:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_DOCX_SIZE:
                raise HTTPException(status_code=413, detail="Le fichier DOCX ne peut pas dépasser 20 Mio.")
            output.write(chunk)
    if size == 0:
        raise HTTPException(status_code=400, detail="Le fichier DOCX est vide.")
    try:
        with zipfile.ZipFile(destination) as archive:
            if archive.testzip() is not None:
                raise HTTPException(status_code=400, detail="Le fichier DOCX est endommagé.")
            if sum(item.file_size for item in archive.infolist()) > MAX_EXPANDED_DOCX_SIZE:
                raise HTTPException(status_code=413, detail="Le contenu DOCX décompressé dépasse 100 Mio.")
            if "word/document.xml" not in archive.namelist():
                raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un DOCX valide.")
    except zipfile.BadZipFile as error:
        raise HTTPException(status_code=400, detail="Le fichier transmis n’est pas un DOCX valide.") from error


def _page_break_count(paragraph: object) -> int:
    count = 0
    for element in paragraph._p.iter():
        if element.tag == qn("w:lastRenderedPageBreak"):
            count += 1
        elif element.tag == qn("w:br") and element.get(qn("w:type")) == "page":
            count += 1
    return count


def _run_html(run: object) -> str:
    text = escape(run.text).replace("\n", "<br>").replace("\t", "&emsp;")
    if not text:
        return ""
    if run.bold:
        text = f"<strong>{text}</strong>"
    if run.italic:
        text = f"<em>{text}</em>"
    if run.underline:
        text = f"<u>{text}</u>"

    styles: list[str] = []
    color = run.font.color.rgb
    if color:
        styles.append(f"color:#{color}")
    if run.font.size:
        styles.append(f"font-size:{run.font.size.pt:g}pt")
    if run.font.name and re.fullmatch(r"[A-Za-z0-9 ,_-]+", run.font.name):
        styles.append(f"font-family:{run.font.name}")
    return f'<span style="{";".join(styles)}">{text}</span>' if styles else text


def _list_type(paragraph: Paragraph) -> str | None:
    style_name = _normalize(paragraph.style.name if paragraph.style else "")
    if "bullet" in style_name or "puce" in style_name:
        return "ul"
    if "number" in style_name or "numerote" in style_name:
        return "ol"

    properties = paragraph._p.pPr
    numbering = properties.find(qn("w:numPr")) if properties is not None else None
    if numbering is None:
        return None
    num_id_element = numbering.find(qn("w:numId"))
    if num_id_element is None:
        return None
    num_id = num_id_element.get(qn("w:val"))
    numbering_part = paragraph.part.numbering_part.element
    num = next(
        (item for item in numbering_part.findall(qn("w:num")) if item.get(qn("w:numId")) == num_id),
        None,
    )
    if num is None:
        return None
    abstract_id = num.find(qn("w:abstractNumId"))
    if abstract_id is None:
        return None
    abstract = next(
        (
            item for item in numbering_part.findall(qn("w:abstractNum"))
            if item.get(qn("w:abstractNumId")) == abstract_id.get(qn("w:val"))
        ),
        None,
    )
    if abstract is None:
        return None
    level = abstract.find(qn("w:lvl"))
    num_format = level.find(qn("w:numFmt")) if level is not None else None
    return "ul" if num_format is not None and num_format.get(qn("w:val")) == "bullet" else "ol"


def _paragraph_block(paragraph: Paragraph, page: int) -> _DocxBlock:
    text = paragraph.text.strip()
    inline_html = "".join(_run_html(run) for run in paragraph.runs).strip()
    if not inline_html and text:
        inline_html = escape(text)
    alignment = {
        1: "center",
        2: "right",
        3: "justify",
    }.get(paragraph.alignment)
    style = f' style="text-align:{alignment}"' if alignment else ""
    list_type = _list_type(paragraph)
    if list_type:
        return _DocxBlock(text, page, paragraph.style.name if paragraph.style else "", inline_html, list_type)
    return _DocxBlock(
        text,
        page,
        paragraph.style.name if paragraph.style else "",
        f"<p{style}>{inline_html}</p>",
    )


def _table_block(table: Table, page: int) -> _DocxBlock:
    rows: list[str] = []
    text_rows: list[str] = []
    for row in table.rows:
        cells = [cell.text.strip() for cell in row.cells]
        rows.append("<tr>" + "".join(f"<td>{escape(cell)}</td>" for cell in cells) + "</tr>")
        text_rows.append(" | ".join(cell for cell in cells if cell))
    text = "\n".join(row for row in text_rows if row)
    html = f"<table><tbody>{''.join(rows)}</tbody></table>"
    return _DocxBlock(text, page, "Table", html)


def _blocks_html(blocks: list[_DocxBlock]) -> str:
    output: list[str] = []
    list_type: str | None = None
    for block in blocks:
        if block.list_type:
            if list_type != block.list_type:
                if list_type:
                    output.append(f"</{list_type}>")
                list_type = block.list_type
                output.append(f"<{list_type}>")
            output.append(f"<li>{block.html}</li>")
            continue
        if list_type:
            output.append(f"</{list_type}>")
            list_type = None
        output.append(block.html)
    if list_type:
        output.append(f"</{list_type}>")
    return "\n".join(output)


def _normalize_heading_title(title: str) -> str:
    without_number = re.sub(
        r"^\s*(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]?\s+",
        "",
        title,
        flags=re.IGNORECASE,
    )
    return _normalize(without_number)


def _read_docx_paragraphs(docx_path: Path) -> tuple[list[_DocxBlock], int]:
    document = Document(docx_path)
    page = 1
    paragraphs: list[_DocxBlock] = []
    for element in document.element.body.iterchildren():
        if element.tag == qn("w:p"):
            paragraph = Paragraph(element, document)
            text = paragraph.text.strip()
            if text:
                paragraphs.append(_paragraph_block(paragraph, page))
            page += _page_break_count(paragraph)
        elif element.tag == qn("w:tbl"):
            table = Table(element, document)
            paragraphs.append(_table_block(table, page))
        if page > MAX_DOCX_PAGES:
            raise HTTPException(status_code=422, detail="Le document dépasse 500 pages estimées.")
    return paragraphs, page


def _cached_docx_page_count(docx_path: Path) -> int | None:
    with zipfile.ZipFile(docx_path) as archive:
        try:
            properties = ElementTree.fromstring(archive.read("docProps/app.xml"))
        except KeyError:
            return None
        except ElementTree.ParseError as error:
            raise HTTPException(
                status_code=400,
                detail="Les propriétés du document DOCX sont endommagées.",
            ) from error

    pages = properties.find(
        ".//{http://schemas.openxmlformats.org/officeDocument/2006/extended-properties}Pages"
    )
    if pages is None or not pages.text:
        return None
    try:
        page_count = int(pages.text)
    except ValueError:
        return None
    return page_count if page_count > 0 else None


def _estimate_docx_page_count(paragraphs: list[_DocxBlock]) -> int:
    word_count = sum(len(block.text.split()) for block in paragraphs)
    return max(1, ceil(word_count / ESTIMATED_WORDS_PER_PAGE))


def _redistribute_blocks_by_text(
    paragraphs: list[_DocxBlock],
    page_count: int,
) -> list[_DocxBlock]:
    total_words = sum(max(1, len(block.text.split())) for block in paragraphs)
    if not total_words:
        return paragraphs

    redistributed: list[_DocxBlock] = []
    words_before = 0
    for block in paragraphs:
        weight = max(1, len(block.text.split()))
        page = min(page_count, int((words_before + weight / 2) * page_count / total_words) + 1)
        redistributed.append(
            _DocxBlock(block.text, page, block.style_name, block.html, block.list_type)
        )
        words_before += weight
    return redistributed


def _modules_from_paragraphs(
    paragraphs: list[_DocxBlock],
    page_count: int,
    page_number_source: str,
) -> tuple[list[dict], str, str]:
    if page_count > max((block.page for block in paragraphs), default=1):
        paragraphs = _redistribute_blocks_by_text(paragraphs, page_count)

    page_texts: dict[int, list[_DocxBlock]] = {}
    page_titles: dict[int, str] = {}
    for block in paragraphs:
        page_texts.setdefault(block.page, []).append(block)
        is_heading = re.search(r"(?:heading|titre)\s*\d+", block.style_name, re.IGNORECASE)
        is_title = _normalize(block.style_name) in {"title", "titre"}
        if block.page not in page_titles and (is_heading or is_title):
            page_titles[block.page] = block.text

    lessons = [
        {
            "code": f"01.{page}",
            "titre": page_titles.get(page, f"Page {page}"),
            "complete": False,
            "contenu": _blocks_html(page_texts.get(page, [])),
            "pagePdf": page,
            "sousChapitres": [],
        }
        for page in range(1, max(page_texts, default=1) + 1)
    ]
    if not lessons:
        lessons = [{
            "code": "01.1",
            "titre": "Page 1",
            "complete": False,
            "contenu": "",
            "pagePdf": 1,
            "sousChapitres": [],
        }]
    return [{"code": "01", "titre": "Document", "pagePdf": 1, "lecons": lessons}], "pages", page_number_source


def _modules_from_heading_styles(paragraphs: list[_DocxBlock]) -> list[dict]:
    sections: list[dict] = []
    current: dict | None = None
    for block in paragraphs:
        match = re.search(r"(?:heading|titre)\s*(\d+)", block.style_name, re.IGNORECASE)
        if match:
            current = {
                "level": int(match.group(1)),
                "title": block.text,
                "page": block.page,
                "paragraphs": [],
            }
            sections.append(current)
        elif current is not None:
            current["paragraphs"].append(block)

    if not sections:
        page_count = max((block.page for block in paragraphs), default=1)
        return _modules_from_paragraphs(paragraphs, page_count, "page_breaks")[0]

    minimum_level = min(section["level"] for section in sections)
    modules: list[dict] = []
    current_module: dict | None = None
    module_index = 0
    lesson_index = 0
    for section in sections:
        if section["level"] == minimum_level:
            module_index += 1
            lesson_index = 0
            current_module = {
                "code": f"{module_index:02d}",
                "titre": section["title"],
                "pagePdf": section["page"],
                "lecons": [],
                "paragraphs": list(section["paragraphs"]),
            }
            modules.append(current_module)
        elif current_module is not None and section["level"] == minimum_level + 1:
            lesson_index += 1
            current_module["lecons"].append(
                {
                    "code": f"{current_module['code']}.{lesson_index}",
                    "titre": section["title"],
                    "complete": False,
                    "contenu": _blocks_html(section["paragraphs"]),
                    "pagePdf": section["page"],
                    "sousChapitres": [],
                }
            )
        elif current_module is not None:
            if current_module["lecons"]:
                lesson = current_module["lecons"][-1]
                lesson["contenu"] = "\n".join(
                    part
                    for part in (
                        lesson["contenu"],
                        f"<h3>{escape(section['title'])}</h3>",
                        _blocks_html(section["paragraphs"]),
                    )
                    if part
                )
            else:
                current_module["paragraphs"].append(
                    _DocxBlock(section["title"], section["page"], "Heading 3", f"<h3>{escape(section['title'])}</h3>")
                )
                current_module["paragraphs"].extend(section["paragraphs"])

    for module in modules:
        if not module["lecons"]:
            module["lecons"].append(
                {
                    "code": f"{module['code']}.1",
                    "titre": "Contenu",
                    "complete": False,
                    "contenu": _blocks_html(module.pop("paragraphs")),
                    "pagePdf": module["pagePdf"],
                    "sousChapitres": [],
                }
            )
        else:
            if module["paragraphs"]:
                first_lesson = module["lecons"][0]
                contenu_module = _blocks_html(module["paragraphs"])
                first_lesson["contenu"] = "\n".join(
                    part
                    for part in (contenu_module, first_lesson["contenu"])
                    if part
                )
                module.pop("paragraphs")
    return modules


def _extract_docx(docx_path: Path) -> dict:
    paragraphs, explicit_page_count = _read_docx_paragraphs(docx_path)
    cached_page_count = _cached_docx_page_count(docx_path)
    content_page_count = _estimate_docx_page_count(paragraphs)
    utiliser_proprietes_document = (
        cached_page_count is not None
        and cached_page_count > explicit_page_count
    )
    estimated_page_count = max(
        explicit_page_count,
        cached_page_count if utiliser_proprietes_document else content_page_count,
    )
    if estimated_page_count > MAX_DOCX_PAGES:
        raise HTTPException(status_code=422, detail="Le document dépasse 500 pages estimées.")
    page_number_source = (
        "document_properties" if utiliser_proprietes_document
        else "content_estimate" if content_page_count > explicit_page_count
        else "page_breaks"
    )
    modules, mode, page_number_source = _modules_from_paragraphs(
        paragraphs,
        estimated_page_count,
        page_number_source,
    )
    return {
        "modules": modules,
        "estimated_page_count": estimated_page_count,
        "page_number_source": page_number_source,
        "mode": mode,
    }


def extract_course_docx_module_content(
    docx_path: Path,
    module_titles: list[str],
    module_order: int,
) -> list[dict[str, str | int | None]] | None:
    paragraphs, _ = _read_docx_paragraphs(docx_path)
    extracted_modules = _modules_from_heading_styles(paragraphs)
    normalized_titles = {
        _normalize_heading_title(title)
        for title in module_titles
        if title.strip()
    }
    matches = [
        (index, module)
        for index, module in enumerate(extracted_modules, start=1)
        if _normalize_heading_title(module["titre"]) in normalized_titles
    ]

    if len(matches) == 1:
        selected = matches[0][1]
    elif len(matches) > 1 and module_order <= len(extracted_modules):
        selected = extracted_modules[module_order - 1]
        if _normalize_heading_title(selected["titre"]) not in normalized_titles:
            return None
    elif not matches and len(extracted_modules) == 1 and module_order == 1:
        selected = extracted_modules[0]
    else:
        return None

    sources: list[dict[str, str | int | None]] = [
        {
            "type": "docx_module",
            "id": f"docx-module-{selected['code']}",
            "titre": selected["titre"],
            "page_pdf": selected.get("pagePdf"),
            "contenu_texte": None,
        }
    ]
    for lesson in selected["lecons"]:
        sources.append(
            {
                "type": "docx_lecon",
                "id": f"docx-lecon-{lesson['code']}",
                "titre": lesson["titre"],
                "page_pdf": lesson.get("pagePdf"),
                "contenu_texte": lesson.get("contenu") or None,
            }
        )
    return sources


def extract_course_docx_module_images(
    docx_path: Path,
    module_titles: list[str],
    module_order: int,
) -> list[dict[str, str | int | None]]:
    document = Document(docx_path)
    normalized_titles = {
        _normalize_heading_title(title)
        for title in module_titles
        if title.strip()
    }
    paragraphs, _ = _read_docx_paragraphs(docx_path)
    extracted_modules = _modules_from_heading_styles(paragraphs)
    matches = [
        (index, module)
        for index, module in enumerate(extracted_modules, start=1)
        if _normalize_heading_title(module["titre"]) in normalized_titles
    ]
    if len(matches) == 1:
        selected_index, selected_module = matches[0]
    elif len(matches) > 1 and module_order <= len(extracted_modules):
        selected_index = module_order
        selected_module = extracted_modules[selected_index - 1]
        if _normalize_heading_title(selected_module["titre"]) not in normalized_titles:
            return []
    elif not matches and len(extracted_modules) == 1 and module_order == 1:
        selected_index, selected_module = 1, extracted_modules[0]
    else:
        return []

    heading_levels: list[int] = []
    for element in document.element.body.iterchildren():
        if element.tag != qn("w:p"):
            continue
        paragraph = Paragraph(element, document)
        style_name = paragraph.style.name if paragraph.style else ""
        match = re.search(r"(?:heading|titre)\s*(\d+)", style_name, re.IGNORECASE)
        if match:
            heading_levels.append(int(match.group(1)))
    selected_title = str(selected_module["titre"])
    selected_title_normalized = _normalize_heading_title(selected_title)
    target_titles = normalized_titles if matches else {selected_title_normalized}
    if heading_levels:
        selected_level: int | None = min(heading_levels)
        selected_occurrence = (
            sum(
                1
                for candidate_index, candidate in matches
                if _normalize_heading_title(candidate["titre"]) == selected_title_normalized
                and candidate_index <= selected_index
            )
            if matches
            else 1
        )
    elif len(extracted_modules) == 1 and module_order == 1:
        selected_level = None
        selected_occurrence = 1
    else:
        return []

    images: list[dict[str, str | int | None]] = []
    seen_parts: set[str] = set()
    active = selected_level is None
    page = 1
    image_index = 0
    matching_occurrence = 0
    for element in document.element.body.iterchildren():
        is_paragraph = element.tag == qn("w:p")
        if is_paragraph:
            paragraph = Paragraph(element, document)
            style_name = paragraph.style.name if paragraph.style else ""
            heading = re.search(r"(?:heading|titre)\s*(\d+)", style_name, re.IGNORECASE)
            if heading and selected_level is not None and int(heading.group(1)) <= selected_level:
                if active:
                    break
                if (
                    int(heading.group(1)) == selected_level
                    and _normalize_heading_title(paragraph.text) in target_titles
                ):
                    matching_occurrence += 1
                    if matching_occurrence == selected_occurrence:
                        active = True
                        selected_title = paragraph.text.strip()
            elif heading and selected_level is None and not active:
                active = True
            page += _page_break_count(paragraph)
        if not active:
            continue

        for blip in element.iter(qn("a:blip")):
            relationship_id = blip.get(qn("r:embed"))
            image_part = document.part.related_parts.get(relationship_id or "")
            if image_part is None or not image_part.content_type.startswith("image/"):
                continue
            part_name = str(image_part.partname)
            if part_name in seen_parts:
                continue
            seen_parts.add(part_name)
            image_index += 1
            images.append(
                {
                    "id": f"docx-image-{image_index}",
                    "type": "docx_image",
                    "titre": f"Illustration {image_index} · {selected_title}",
                    "page_pdf": page,
                    "contenu_texte": None,
                    "image_base64": base64.b64encode(image_part.blob).decode("ascii"),
                }
            )
    return images


async def create_docx_preview(upload: UploadFile) -> dict:
    with tempfile.TemporaryDirectory(prefix="docx-preview-") as temporary_dir:
        docx_path = Path(temporary_dir) / "source.docx"
        await _save_upload(upload, docx_path)
        return await run_in_threadpool(_extract_docx, docx_path)


def course_docx_path(course_id: str) -> Path:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    return COURSE_DOCUMENT_ROOT / safe_course_id / "document.docx"


async def save_course_docx(course_id: str, upload: UploadFile) -> Path:
    destination = course_docx_path(course_id)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="docx-", dir=destination.parent) as temporary_dir:
        docx_path = Path(temporary_dir) / "source.docx"
        await _save_upload(upload, docx_path)
        os.replace(docx_path, destination)
    destination.with_name("document.pdf").unlink(missing_ok=True)
    return destination

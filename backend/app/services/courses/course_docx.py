from __future__ import annotations

import base64
from dataclasses import dataclass
from html import escape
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
from app.services.storage.object_storage import (
    cached_object_path,
    delete_object,
    object_exists,
    put_file,
)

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
    style: str = ""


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


def _points(value: object) -> str | None:
    points = getattr(value, "pt", None)
    return f"{points:g}pt" if isinstance(points, (int, float)) else None


def _font_css_styles(font: object) -> list[str]:
    styles: list[str] = []
    color = getattr(getattr(font, "color", None), "rgb", None)
    if color:
        styles.append(f"color:#{color}")
    size = _points(getattr(font, "size", None))
    if size:
        styles.append(f"font-size:{size}")
    name = getattr(font, "name", None)
    if name and re.fullmatch(r"[A-Za-z0-9 ,_-]+", name):
        styles.append(f"font-family:{name}")

    decorations = []
    if getattr(font, "underline", None):
        decorations.append("underline")
    if getattr(font, "strike", None) or getattr(font, "double_strike", None):
        decorations.append("line-through")
    if decorations:
        styles.append(f"text-decoration:{' '.join(decorations)}")
    if getattr(font, "double_strike", None):
        styles.append("text-decoration-style:double")
    if getattr(font, "superscript", None):
        styles.append("vertical-align:super")
    elif getattr(font, "subscript", None):
        styles.append("vertical-align:sub")
    if getattr(font, "all_caps", None):
        styles.append("text-transform:uppercase")
    if getattr(font, "small_caps", None):
        styles.append("font-variant:small-caps")

    highlight = getattr(font, "highlight_color", None)
    highlight_colors = {
        "BLACK": "#000000",
        "BLUE": "#0000FF",
        "BRIGHT_GREEN": "#00FF00",
        "DARK_BLUE": "#000080",
        "DARK_RED": "#800000",
        "DARK_YELLOW": "#808000",
        "GRAY_25": "#C0C0C0",
        "GRAY_50": "#808080",
        "GREEN": "#008000",
        "PINK": "#FF00FF",
        "RED": "#FF0000",
        "TEAL": "#008080",
        "TURQUOISE": "#00FFFF",
        "VIOLET": "#800080",
        "WHITE": "#FFFFFF",
        "YELLOW": "#FFFF00",
    }
    highlight_color = highlight_colors.get(getattr(highlight, "name", ""))
    if highlight_color:
        styles.append(f"background-color:{highlight_color}")
    return styles


def _resolved_style_fonts(style: object | None) -> list[object]:
    chain: list[object] = []
    visited: set[int] = set()
    while style is not None and id(style) not in visited:
        visited.add(id(style))
        chain.append(getattr(style, "font", None))
        style = getattr(style, "base_style", None)
    return list(reversed([font for font in chain if font is not None]))


def _run_html(run: object, style_fonts: list[object]) -> str:
    text = escape(run.text).replace("\n", "<br>").replace("\t", "&emsp;")
    font = run.font
    if not text:
        return ""
    if run.bold:
        text = f"<strong>{text}</strong>"
    if run.italic:
        text = f"<em>{text}</em>"
    if run.underline:
        text = f"<u>{text}</u>"
    if font.strike or font.double_strike:
        text = f"<s>{text}</s>"
    if font.superscript:
        text = f"<sup>{text}</sup>"
    elif font.subscript:
        text = f"<sub>{text}</sub>"

    styles = [
        style
        for inherited_font in [*style_fonts, font]
        for style in _font_css_styles(inherited_font)
    ]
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
    style_fonts = _resolved_style_fonts(paragraph.style)
    inline_html = "".join(_run_html(run, style_fonts) for run in paragraph.runs).strip()
    if not inline_html and text:
        inline_html = escape(text)
    paragraph_styles: list[str] = []
    alignment = {1: "center", 2: "right", 3: "justify"}.get(paragraph.alignment)
    if alignment:
        paragraph_styles.append(f"text-align:{alignment}")
    paragraph_format = paragraph.paragraph_format
    for property_name, css_name in (
        ("left_indent", "margin-left"),
        ("right_indent", "margin-right"),
        ("first_line_indent", "text-indent"),
        ("space_before", "margin-top"),
        ("space_after", "margin-bottom"),
    ):
        value = _points(getattr(paragraph_format, property_name))
        if value:
            paragraph_styles.append(f"{css_name}:{value}")
    line_spacing = paragraph_format.line_spacing
    if isinstance(line_spacing, (int, float)):
        paragraph_styles.append(f"line-height:{line_spacing:g}")
    else:
        value = _points(line_spacing)
        if value:
            paragraph_styles.append(f"line-height:{value}")
    for font in style_fonts:
        paragraph_styles.extend(_font_css_styles(font))
    properties = paragraph._p.pPr
    shading = properties.find(qn("w:shd")) if properties is not None else None
    background = shading.get(qn("w:fill")) if shading is not None else None
    if background and re.fullmatch(r"[0-9A-Fa-f]{6}", background):
        paragraph_styles.append(f"background-color:#{background}")
    style = f' style="{";".join(paragraph_styles)}"' if paragraph_styles else ""
    list_type = _list_type(paragraph)
    if list_type:
        return _DocxBlock(
            text,
            page,
            paragraph.style.name if paragraph.style else "",
            inline_html,
            list_type,
            style,
        )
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
        cell_html: list[str] = []
        for cell in row.cells:
            paragraphs = [_paragraph_block(paragraph, page) for paragraph in cell.paragraphs]
            contenu = _blocks_html(paragraphs)
            if len(paragraphs) == 1 and paragraphs[0].html.startswith("<p>"):
                contenu = paragraphs[0].html[3:-4]
            properties = cell._tc.tcPr
            shading = properties.find(qn("w:shd")) if properties is not None else None
            background = shading.get(qn("w:fill")) if shading is not None else None
            style = (
                f' style="background-color:#{background}"'
                if background and re.fullmatch(r"[0-9A-Fa-f]{6}", background)
                else ""
            )
            cell_html.append(f"<td{style}>{contenu}</td>")
        rows.append("<tr>" + "".join(cell_html) + "</tr>")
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
            output.append(f"<li{block.style}>{block.html}</li>")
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
        return []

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


def _toc_entry(block: _DocxBlock) -> dict[str, int | str] | None:
    style = _normalize(block.style_name)
    match = re.match(r"(?:tabledesmatieres|tableofcontents|toc|tm)(\d+)", style)
    if not match:
        return None

    level = int(match.group(1))
    parts = re.split(r"\t+", block.text.strip())
    page: int | None = None
    title = block.text.strip()
    if len(parts) > 1 and parts[-1].strip().isdigit():
        page = int(parts[-1].strip())
        title = "\t".join(parts[:-1]).strip()
    else:
        page_match = re.search(r"(?:\.{2,}|…|\s{2,})(\d+)\s*$", title)
        if page_match:
            page = int(page_match.group(1))
            title = title[: page_match.start()].strip()

    title = re.sub(r"[.\u2026\s]+$", "", title).strip()
    title = re.sub(
        r"^\s*(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]?\s+",
        "",
        title,
        flags=re.IGNORECASE,
    )
    if not title:
        return None
    entry: dict[str, int | str] = {
        "level": max(1, level),
        "title": title,
    }
    if page and page > 0:
        entry["page"] = page
    return entry


def _modules_from_table_of_contents(paragraphs: list[_DocxBlock]) -> tuple[list[dict], int]:
    entries = [entry for block in paragraphs if (entry := _toc_entry(block))]
    if not entries:
        return [], 0

    last_toc_index = max(
        index for index, block in enumerate(paragraphs) if _toc_entry(block) is not None
    )
    body = [
        block
        for index, block in enumerate(paragraphs)
        if index > last_toc_index and _toc_entry(block) is None
    ]

    cursor = 0
    for entry in entries:
        title = str(entry["title"])
        entry["body_index"] = -1
        for index in range(cursor, len(body)):
            if _normalize_heading_title(body[index].text) == _normalize_heading_title(title):
                entry["body_index"] = index
                cursor = index + 1
                break

    matched_positions = [
        int(entry["body_index"])
        for entry in entries
        if int(entry["body_index"]) >= 0
    ]
    for entry in entries:
        start = int(entry["body_index"])
        if start < 0:
            entry["content"] = ""
            continue
        end = next((position for position in matched_positions if position > start), len(body))
        entry["content"] = _blocks_html(body[start + 1 : end])

    minimum_level = min(int(entry["level"]) for entry in entries)
    modules: list[dict] = []
    current_module: dict | None = None
    current_parent: dict | None = None
    parent_levels: list[tuple[int, dict]] = []
    for entry in entries:
        level = int(entry["level"])
        title = str(entry["title"])
        page = entry.get("page")
        page_number = int(page) if isinstance(page, int) else None
        if level == minimum_level:
            module_index = len(modules) + 1
            current_module = {
                "code": f"{module_index:02d}",
                "titre": title,
                "pagePdf": page_number,
                "lecons": [],
            }
            modules.append(current_module)
            current_parent = None
            parent_levels = []
            continue
        if current_module is None:
            continue

        if level == minimum_level + 1:
            lesson_index = len(current_module["lecons"]) + 1
            current_parent = {
                "code": f"{current_module['code']}.{lesson_index}",
                "titre": title,
                "complete": False,
                "contenu": str(entry["content"]),
                "pagePdf": page_number,
                "sousChapitres": [],
            }
            current_module["lecons"].append(current_parent)
            parent_levels = [(level, current_parent)]
            continue
        if current_parent is None:
            continue

        while parent_levels and parent_levels[-1][0] >= level:
            parent_levels.pop()
        parent = parent_levels[-1][1] if parent_levels else current_parent
        child_index = len(parent.get("sousChapitres", [])) + 1
        child = {
            "code": f"{parent['code']}.{child_index}",
            "titre": title,
            "complete": False,
            "contenu": str(entry["content"]),
            "pagePdf": page_number,
            "sousChapitres": [],
        }
        parent.setdefault("sousChapitres", []).append(child)
        parent_levels.append((level, child))

    body_html = _blocks_html(body)
    first_lesson = next(
        (
            lesson
            for module in modules
            for lesson in module["lecons"]
        ),
        None,
    )
    if first_lesson is not None and body_html and not matched_positions:
        first_lesson["contenu"] = body_html

    for module in modules:
        if not module["lecons"]:
            module["lecons"].append(
                {
                    "code": f"{module['code']}.1",
                    "titre": "Contenu",
                    "complete": False,
                    "contenu": body_html if not matched_positions else "",
                    "pagePdf": module["pagePdf"],
                    "sousChapitres": [],
                }
            )

    return modules, max(
        (int(entry["page"]) for entry in entries if isinstance(entry.get("page"), int)),
        default=0,
    )


def _modules_from_pages(
    paragraphs: list[_DocxBlock],
    estimated_page_count: int,
    page_number_source: str,
) -> list[dict]:
    content = [block for block in paragraphs if _toc_entry(block) is None]
    page_blocks: dict[int, list[_DocxBlock]] = {}
    if page_number_source == "page_breaks" and estimated_page_count > 1:
        for block in content:
            page_blocks.setdefault(block.page, []).append(block)
    elif content:
        page_count = max(1, min(estimated_page_count, len(content)))
        total_words = sum(max(1, len(block.text.split())) for block in content)
        words_per_page = max(1, ceil(total_words / page_count))
        page = 1
        words_on_page = 0
        for block in content:
            block_words = max(1, len(block.text.split()))
            if (
                words_on_page
                and words_on_page + block_words > words_per_page
                and page < page_count
            ):
                page += 1
                words_on_page = 0
            page_blocks.setdefault(page, []).append(block)
            words_on_page += block_words
    else:
        page_blocks[1] = []

    return [
        {
            "code": "01",
            "titre": "Document DOCX",
            "pagePdf": min(page_blocks),
            "lecons": [
                {
                    "code": f"01.{index}",
                    "titre": f"Page {page}",
                    "complete": False,
                    "contenu": _blocks_html(blocks),
                    "pagePdf": page,
                    "sousChapitres": [],
                }
                for index, (page, blocks) in enumerate(sorted(page_blocks.items()), start=1)
            ],
        }
    ]


def _modules_from_text(paragraphs: list[_DocxBlock]) -> list[dict]:
    content = [block for block in paragraphs if _toc_entry(block) is None]
    if not content:
        return []
    return [
        {
            "code": "01",
            "titre": "Document DOCX",
            "lecons": [
                {
                    "code": "01.1",
                    "titre": "Contenu",
                    "complete": False,
                    "contenu": _blocks_html(content),
                    "sousChapitres": [],
                }
            ],
        }
    ]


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
    modules = _modules_from_heading_styles(paragraphs)
    mode = "headings"
    if not modules:
        modules, toc_page_count = _modules_from_table_of_contents(paragraphs)
        if modules:
            if toc_page_count:
                estimated_page_count = max(estimated_page_count, toc_page_count)
                page_number_source = "table_of_contents"
        else:
            pagination_disponible = (
                page_number_source == "document_properties"
                or (page_number_source == "page_breaks" and explicit_page_count > 1)
            )
            if pagination_disponible:
                modules = _modules_from_pages(
                    paragraphs,
                    estimated_page_count,
                    page_number_source,
                )
                mode = "pages"
            else:
                modules = _modules_from_text(paragraphs)
                mode = "text"
                estimated_page_count = 0
                page_number_source = "unavailable"
    if estimated_page_count > MAX_DOCX_PAGES:
        raise HTTPException(status_code=422, detail="Le document dépasse 500 pages estimées.")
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
    if not extracted_modules:
        extracted_modules, _ = _modules_from_table_of_contents(paragraphs)
    if not extracted_modules:
        extracted_modules = _modules_from_text(paragraphs)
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
    if not extracted_modules:
        extracted_modules = _modules_from_text(paragraphs)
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


def course_docx_key(course_id: str) -> str:
    try:
        safe_course_id = str(UUID(course_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Cours introuvable.") from error
    return f"courses/{safe_course_id}/source/document.docx"


def course_docx_path(course_id: str) -> Path:
    return cached_object_path(course_docx_key(course_id))


def course_docx_exists(course_id: str) -> bool:
    return object_exists(course_docx_key(course_id))


async def save_course_docx(course_id: str, upload: UploadFile) -> Path:
    key = course_docx_key(course_id)
    with tempfile.TemporaryDirectory(prefix="docx-") as temporary_dir:
        docx_path = Path(temporary_dir) / "source.docx"
        await _save_upload(upload, docx_path)
        await run_in_threadpool(
            put_file,
            key,
            docx_path,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
    for extension in ("pdf", "pptx", "xlsx"):
        delete_object(f"courses/{UUID(course_id)}/source/document.{extension}")
    return cached_object_path(key)

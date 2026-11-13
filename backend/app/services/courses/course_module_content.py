from __future__ import annotations

import base64
from pathlib import Path

import pymupdf
from fastapi import HTTPException

from app.models.entities import Course, CourseModule, Lesson
from app.services.courses import course_docx, course_pdf_storage
from app.services.courses.course_module_page_storage import course_module_page_path

MAX_GENERATION_VISUALS = 8


def _ordered_lessons(lessons: list[Lesson]) -> list[Lesson]:
    ordered: list[Lesson] = []
    for lesson in sorted(lessons, key=lambda item: item.ordre):
        ordered.append(lesson)
        ordered.extend(_ordered_lessons(lesson.sous_chapitres))
    return ordered


def _module_start_page(module: CourseModule) -> int | None:
    if module.page_pdf is not None:
        return module.page_pdf
    lesson_pages = [
        lesson.page_pdf
        for lesson in _ordered_lessons(
            [lesson for lesson in module.lecons if lesson.parent_id is None]
        )
        if lesson.page_pdf is not None
    ]
    return min(lesson_pages) if lesson_pages else None


def build_module_content_preview(
    course: Course,
    module: CourseModule,
    document_type: str | None,
    document_available: bool,
    pdf_path: Path | None = None,
) -> dict[str, object]:
    modules = sorted(course.modules, key=lambda item: item.ordre)
    start_page = _module_start_page(module)
    next_start_page = None
    for candidate in modules:
        if candidate.ordre <= module.ordre:
            continue
        next_start_page = _module_start_page(candidate)
        if next_start_page is not None:
            break
    if module.page_pdf_fin is not None:
        end_page = module.page_pdf_fin
    elif start_page is not None and next_start_page is not None:
        end_page = next_start_page - 1
    else:
        end_page = None

    sources = [
        {
            "type": "module",
            "id": module.id,
            "titre": module.titre,
            "page_pdf": module.page_pdf,
            "page_pdf_fin": module.page_pdf_fin,
            "contenu_texte": module.contenu_texte,
        }
    ]
    sources.extend(
        {
            "type": "lecon",
            "id": lesson.id,
            "titre": lesson.titre,
            "page_pdf": lesson.page_pdf,
            "page_pdf_fin": lesson.page_pdf_fin,
            "contenu_texte": lesson.contenu_texte,
        }
        for lesson in _ordered_lessons(
            [lesson for lesson in module.lecons if lesson.parent_id is None]
        )
    )

    pages_pdf_analysees: list[int] = []
    pages_pdf_sans_texte: list[int] = []
    content_state = ""
    if pdf_path is not None:
        if start_page is None:
            content_state = "pages_module_inconnues"
        else:
            try:
                document = pymupdf.open(pdf_path)
            except pymupdf.FileDataError as error:
                raise HTTPException(
                    status_code=422,
                    detail="Le PDF enregistré du cours ne peut pas être lu.",
                ) from error

            with document:
                if document.is_encrypted:
                    raise HTTPException(
                        status_code=422,
                        detail="Le PDF du cours est protégé et ne peut pas être extrait.",
                    )
                if start_page > document.page_count:
                    raise HTTPException(
                        status_code=422,
                        detail="La page de début du module dépasse le nombre de pages du PDF.",
                    )
                end_page = min(
                    end_page if end_page is not None else document.page_count,
                    document.page_count,
                )
                if end_page < start_page:
                    raise HTTPException(
                        status_code=422,
                        detail="Les pages de début et de fin du module sont incohérentes.",
                    )

                for page_number in range(start_page, end_page + 1):
                    page_text = document.load_page(page_number - 1).get_text(
                        "text",
                        sort=True,
                    ).strip()
                    pages_pdf_analysees.append(page_number)
                    if page_text:
                        sources.append(
                            {
                                "type": "page_pdf",
                                "id": f"pdf-page-{page_number}",
                                "titre": f"Page {page_number}",
                                "page_pdf": page_number,
                                "contenu_texte": page_text,
                            }
                        )
                    else:
                        pages_pdf_sans_texte.append(page_number)

    has_stored_text = any(
        source["contenu_texte"] and source["contenu_texte"].strip()
        for source in sources
        if source["type"] != "page_pdf"
    )
    has_pdf_text = any(source["type"] == "page_pdf" for source in sources)
    if has_pdf_text:
        content_state = "texte_pdf_extrait"
    elif pdf_path is not None and pages_pdf_analysees:
        content_state = "pdf_sans_texte_exploitable"
    elif has_stored_text:
        content_state = "texte_stocke_disponible"
    elif document_available and content_state != "pages_module_inconnues":
        content_state = "document_disponible_sans_texte_stocke"
    elif not document_available:
        content_state = "aucune_source_disponible"

    return {
        "cours_id": course.id,
        "cours_titre": course.titre,
        "module_id": module.id,
        "module_titre": module.titre,
        "document_type": document_type,
        "document_disponible": document_available,
        "page_debut": start_page,
        "page_fin": end_page,
        "pages_pdf_analysees": pages_pdf_analysees,
        "pages_pdf_sans_texte": pages_pdf_sans_texte,
        "etat_contenu": content_state,
        "sources": sources,
    }


def build_module_generation_context(
    course: Course,
    module: CourseModule,
    use_visuals: bool,
) -> dict[str, object]:
    pdf_path = course_pdf_storage.course_pdf_path(course.id)
    docx_path = course_docx.course_docx_path(course.id)
    pdf_available = pdf_path.is_file()
    docx_available = docx_path.is_file()
    document_type = "PDF" if pdf_available else "DOCX" if docx_available else None
    preview = build_module_content_preview(
        course,
        module,
        document_type,
        pdf_available or docx_available,
        pdf_path if pdf_available else None,
    )

    docx_images: list[dict[str, str | int | None]] = []
    if docx_available:
        module_titles = [module.titre]
        if 0 < module.ordre <= len(course.source_modules):
            source_title = course.source_modules[module.ordre - 1].get("titre")
            if source_title:
                module_titles.append(str(source_title))
        if preview["etat_contenu"] != "texte_stocke_disponible":
            docx_sources = course_docx.extract_course_docx_module_content(
                docx_path,
                module_titles,
                module.ordre,
            )
            if docx_sources:
                preview["sources"].extend(docx_sources)
                preview["etat_contenu"] = "texte_docx_extrait"
        if use_visuals:
            docx_images = course_docx.extract_course_docx_module_images(
                docx_path,
                module_titles,
                module.ordre,
            )

    visuals: list[dict[str, str | int | None]] = []
    if use_visuals and pdf_available and preview["pages_pdf_analysees"]:
        pages = list(preview["pages_pdf_analysees"])
        textless_pages = set(preview["pages_pdf_sans_texte"])
        selected_pages = [page for page in pages if page in textless_pages]
        selected_pages.extend(page for page in pages if page not in textless_pages)
        selected_pages = selected_pages[:MAX_GENERATION_VISUALS]
        with pymupdf.open(pdf_path) as document:
            for page_number in selected_pages:
                stored_page = course_module_page_path(course.id, module.id, page_number)
                if stored_page.is_file():
                    image_data = stored_page.read_bytes()
                else:
                    pixmap = document.load_page(page_number - 1).get_pixmap(
                        matrix=pymupdf.Matrix(1, 1),
                        alpha=False,
                    )
                    image_data = pixmap.tobytes("jpeg", jpg_quality=65)
                visuals.append(
                    {
                        "id": f"pdf-page-{page_number}",
                        "type": "page_pdf",
                        "titre": f"Page {page_number}",
                        "page_pdf": page_number,
                        "contenu_texte": None,
                        "image_base64": base64.b64encode(image_data).decode("ascii"),
                    }
                )

    visuals.extend(docx_images[:MAX_GENERATION_VISUALS])
    return {"preview": preview, "visuals": visuals[:MAX_GENERATION_VISUALS]}

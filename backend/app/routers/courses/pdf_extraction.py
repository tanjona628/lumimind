"""Routes d'extraction et d'analyse du contenu PDF."""

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from app.routers.courses.dependencies import allow_manager, allow_user
from app.services.courses.course_pdf_crop import (
    detect_course_pdf_visual_candidates,
    extract_course_pdf_crop_html,
    extract_course_pdf_page_html,
    extract_course_pdf_pages_html,
    extract_course_pdf_selected_pages_html,
)

router = APIRouter(dependencies=[Depends(allow_user)])


@router.post("/pdf/crop-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_crop(
    file: UploadFile = File(...),
    page_number: int = Query(..., ge=1),
    x: float = Query(..., ge=0, le=1),
    y: float = Query(..., ge=0, le=1),
    width: float = Query(..., gt=0, le=1),
    height: float = Query(..., gt=0, le=1),
):
    try:
        html = extract_course_pdf_crop_html(
            await file.read(), page_number, x, y, width, height
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"html": html}


@router.post("/pdf/visual-candidates", dependencies=[Depends(allow_manager)])
async def detect_course_pdf_visuals(
    file: UploadFile = File(...),
    page_start: int = Query(..., ge=1),
    page_end: int = Query(..., ge=1),
):
    try:
        candidates = detect_course_pdf_visual_candidates(
            await file.read(),
            page_start,
            page_end,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"candidates": candidates}


@router.post("/pdf/page-text-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_page_text(
    file: UploadFile = File(...),
    page_number: int = Query(..., ge=1),
):
    try:
        html = extract_course_pdf_page_html(await file.read(), page_number)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"html": html}


@router.post("/pdf/pages-text-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_pages_text(
    file: UploadFile = File(...),
    page_start: int = Query(..., ge=1),
    page_end: int = Query(..., ge=1),
):
    try:
        pages = extract_course_pdf_pages_html(
            await file.read(), page_start, page_end
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"pages": pages}


@router.post("/pdf/selected-pages-text-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_selected_pages_text(
    file: UploadFile = File(...),
    page_numbers: list[int] = Query(...),
):
    try:
        pages = extract_course_pdf_selected_pages_html(
            await file.read(), page_numbers
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"pages": pages}

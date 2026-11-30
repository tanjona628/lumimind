"""API Cours : catalogue, leçons, et auteure."""

from fastapi import APIRouter

from app.routers.courses import cours, lecons, pdf_extraction

PREFIX = "/api/courses"
TAGS = ["Cours"]

router = APIRouter()
router.include_router(cours.router, prefix=PREFIX, tags=TAGS)
router.include_router(cours.validation_router, prefix=PREFIX, tags=TAGS)
router.include_router(lecons.router, prefix=PREFIX, tags=TAGS)
router.include_router(pdf_extraction.router, prefix=PREFIX, tags=TAGS)

__all__ = ["router"]

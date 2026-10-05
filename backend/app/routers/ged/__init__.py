"""Banque documentaire (GED) : documents versionnés et médias."""

from fastapi import APIRouter

from app.routers.ged import documents, lecture, medias

router = APIRouter(prefix="/api/ged", tags=["GED"])
router.include_router(lecture.router)
router.include_router(documents.router)
router.include_router(medias.router)

__all__ = ["router"]

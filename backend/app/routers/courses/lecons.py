"""Routes des leçons d'un cours."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.routers.courses.dependencies import allow_manager, allow_user
from app.routers.ged.medias import extract_media_ids, persist_course_media
from app.schemas.cours import LessonCreate, LessonRead, LessonUpdate
from app.services.lecon_service import LessonService

router = APIRouter(dependencies=[Depends(allow_user)])


@router.get("/{course_id}/lessons")
def get_lessons(course_id: str, db: Session = Depends(obtenir_session)):
    return [LessonRead.model_validate(lecon) for lecon in LessonService.get_lessons(db, course_id)]


@router.post(
    "/{course_id}/lessons",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager)],
)
def add_lesson(
    course_id: str,
    lesson_data: LessonCreate,
    db: Session = Depends(obtenir_session),
):
    try:
        lesson = LessonService.add_lesson(db, course_id, lesson_data)
        persist_course_media(extract_media_ids(lesson.contenu_texte))
        return LessonRead.model_validate(lesson)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.put("/{course_id}/lessons/{lesson_id}", dependencies=[Depends(allow_manager)])
def update_lesson(
    course_id: str,
    lesson_id: str,
    lesson_data: LessonUpdate,
    db: Session = Depends(obtenir_session),
):
    lesson = LessonService.update_lesson(db, lesson_id, lesson_data)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Leçon introuvable")
    persist_course_media(extract_media_ids(lesson.contenu_texte))
    return LessonRead.model_validate(lesson)


@router.delete("/{course_id}/lessons/{lesson_id}", dependencies=[Depends(allow_manager)])
def delete_lesson(course_id: str, lesson_id: str, db: Session = Depends(obtenir_session)):
    if not LessonService.delete_lesson(db, lesson_id):
        raise HTTPException(status_code=404, detail="Leçon introuvable")
    return {"message": "Leçon supprimée avec succès"}

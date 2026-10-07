"""Routes CRUD des cours."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.models.entities import Quiz
from app.models.utilisateur import User
from app.routers.courses.dependencies import allow_manager, allow_user, current_user
from app.routers.ged.medias import extract_media_ids, persist_course_media, remove_course_media
from app.schemas.cours import CourseCreate, CourseRead, CourseUpdate
from app.services.course_service import CourseService

router = APIRouter(dependencies=[Depends(allow_user)])


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_course(
    course_data: CourseCreate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    user: User = Depends(current_user),
):
    course_data.cree_par = user.id
    media_ids = {
        media_id
        for module in course_data.modules
        for lesson in module.lecons
        for media_id in extract_media_ids(lesson.contenu_texte)
    }
    try:
        course = CourseService.create_course(db, course_data, gpao)
        persist_course_media(media_ids)
        return CourseRead.model_validate(course)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/my-courses", dependencies=[Depends(allow_manager)])
def get_my_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    courses = CourseService.get_courses_by_user(db, user_id=user.id, skip=skip, limit=limit)
    return [CourseRead.model_validate(course) for course in courses]


@router.get("")
def get_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
):
    courses = CourseService.get_courses(db, skip=skip, limit=limit)
    return [CourseRead.model_validate(course) for course in courses]


@router.get("/{course_id}")
def get_course(course_id: str, db: Session = Depends(obtenir_session)):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    return CourseRead.model_validate(course)


@router.put("/{course_id}", dependencies=[Depends(allow_manager)])
def update_course(
    course_id: str,
    course_data: CourseUpdate,
    db: Session = Depends(obtenir_session),
):
    course = CourseService.update_course(db, course_id, course_data)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    return CourseRead.model_validate(course)


@router.delete("/{course_id}", dependencies=[Depends(allow_manager)])
def delete_course(course_id: str, db: Session = Depends(obtenir_session)):
    if db.scalar(select(Quiz.id).where(Quiz.cours_id == course_id)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ce cours est associé à un quiz et ne peut pas être supprimé.",
        )

    media_ids = {
        media_id
        for lesson in CourseService.get_lessons(db, course_id)
        for media_id in extract_media_ids(lesson.contenu_texte)
    }

    try:
        success = CourseService.delete_course(db, course_id)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Ce cours est encore utilisé par d’autres données et ne peut pas être "
                "supprimé. Aucune donnée n'a été supprimée."
            ),
        ) from error
    if not success:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    remove_course_media(media_ids)
    return {"message": "Cours supprimé avec succès"}

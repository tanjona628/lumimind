"""Routes CRUD des cours."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.dependencies import RoleChecker
from app.models.entities import Fonction, LigneProduction, Plan, Processus, Quiz
from app.models.utilisateur import User
from app.routers.courses.dependencies import allow_manager, allow_user, current_user
from app.routers.ged.medias import extract_media_ids, persist_course_media, remove_course_media
from app.schemas.cours import CourseCreate, CourseListItem, CourseRead, CourseUpdate
from app.services.course_service import CourseService

router = APIRouter(dependencies=[Depends(allow_user)])


def _avec_libelles_plpf(db: Session, courses: list[Any]) -> list[CourseListItem]:
    """Joint les 4 niveaux PLPF locaux pour exposer leurs libellés."""
    processus_ids = {course.processus_id for course in courses}
    ligne_ids = {course.ligne_id for course in courses if course.ligne_id}
    plan_ids = {course.plan_id for course in courses if course.plan_id}
    fonction_ids = {course.fonction_id for course in courses if course.fonction_id}

    libelles_processus = {
        item.id: item.libelle
        for item in db.execute(
            select(Processus).where(Processus.id.in_(processus_ids))
        ).scalars()
    }
    libelles_lignes = {
        item.id: item.libelle
        for item in db.execute(
            select(LigneProduction).where(LigneProduction.id.in_(ligne_ids))
        ).scalars()
    }
    libelles_plans = {
        item.id: item.libelle
        for item in db.execute(select(Plan).where(Plan.id.in_(plan_ids))).scalars()
    }
    libelles_fonctions = {
        item.id: item.libelle
        for item in db.execute(
            select(Fonction).where(Fonction.id.in_(fonction_ids))
        ).scalars()
    }
    sources_processus = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Processus).where(Processus.id.in_(processus_ids))).scalars()
    }
    sources_lignes = {
        item.id: item.source_gpao_id
        for item in db.execute(select(LigneProduction).where(LigneProduction.id.in_(ligne_ids))).scalars()
    }
    sources_plans = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Plan).where(Plan.id.in_(plan_ids))).scalars()
    }
    sources_fonctions = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Fonction).where(Fonction.id.in_(fonction_ids))).scalars()
    }

    items: list[CourseListItem] = []
    for course in courses:
        item = CourseListItem.model_validate(course)
        item.processus_label = libelles_processus.get(course.processus_id, '')
        item.ligne_label = libelles_lignes.get(course.ligne_id or '', '')
        item.plan_label = libelles_plans.get(course.plan_id or '', '')
        item.fonction_label = libelles_fonctions.get(course.fonction_id or '', '')
        item.processus_source_id = sources_processus.get(course.processus_id, '')
        item.ligne_source_id = sources_lignes.get(course.ligne_id or '', '')
        item.plan_source_id = sources_plans.get(course.plan_id or '', '')
        item.fonction_source_id = sources_fonctions.get(course.fonction_id or '', '')
        items.append(item)
    return items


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
    return _avec_libelles_plpf(db, courses)


@router.get("")
def get_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
):
    courses = CourseService.get_courses(db, skip=skip, limit=limit)
    return _avec_libelles_plpf(db, courses)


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


@router.post("/{course_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
def submit_course_for_validation(
    course_id: str,
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if course.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être soumis à validation.")

    course.statut = "SOUMIS_N1"
    db.commit()
    db.refresh(course)
    return CourseRead.model_validate(course)


@router.post("/{course_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
def validate_course(
    course_id: str,
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if course.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce cours n’est pas en attente de validation.")

    course.statut = "VALIDE_N1"
    db.commit()
    db.refresh(course)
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

from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import decode_access_token, RoleChecker
from app.schemas.entities import CourseCreate, CourseRead, LessonCreate
from app.services.course_service import CourseService

router = APIRouter(prefix="/api/courses", tags=["Cours"])
allow_manager = RoleChecker(["manager", "superadmin"])
allow_user = RoleChecker(["apprenant", "manager", "superadmin"])


def get_user_id(payload: dict = Depends(decode_access_token)) -> str:
    """Extraire l'ID utilisateur du payload JWT."""
    return str(payload.get("preferred_username") or payload.get("sub") or "")


@router.post("/", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_course(
    course_data: CourseCreate,
    db: Session = Depends(obtenir_session),
    user_id: str = Depends(get_user_id)
):
    """Créer un nouveau cours."""
    try:
        # Utiliser l'ID utilisateur extrait du token
        course_data.cree_par = user_id
        course = CourseService.create_course(db, course_data)
        return CourseRead.model_validate(course)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erreur lors de la création du cours: {str(e)}")


@router.get("/my-courses", dependencies=[Depends(allow_manager)])
def get_my_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user_id: str = Depends(get_user_id)
):
    """Récupérer les cours créés par l'utilisateur connecté."""
    courses = CourseService.get_courses_by_user(db, user_id=user_id, skip=skip, limit=limit)
    return [CourseRead.model_validate(course) for course in courses]


@router.get("/", dependencies=[Depends(allow_user)])
def get_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session)
):
    """Récupérer la liste des cours avec pagination."""
    courses = CourseService.get_courses(db, skip=skip, limit=limit)
    return [CourseRead.model_validate(course) for course in courses]


@router.get("/{course_id}", dependencies=[Depends(allow_user)])
def get_course(course_id: str, db: Session = Depends(obtenir_session)):
    """Récupérer un cours par son ID."""
    course = CourseService.get_course(db, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cours introuvable")
    return CourseRead.model_validate(course)


@router.put("/{course_id}", dependencies=[Depends(allow_manager)])
def update_course(
    course_id: str,
    course_data: dict[str, Any],
    db: Session = Depends(obtenir_session)
):
    """Mettre à jour un cours."""
    course = CourseService.update_course(db, course_id, course_data)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cours introuvable")
    return CourseRead.model_validate(course)


@router.delete("/{course_id}", dependencies=[Depends(allow_manager)])
def delete_course(course_id: str, db: Session = Depends(obtenir_session)):
    """Supprimer un cours."""
    success = CourseService.delete_course(db, course_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cours introuvable")
    return {"message": "Cours supprimé avec succès"}


@router.get("/{course_id}/lessons", dependencies=[Depends(allow_user)])
def get_lessons(course_id: str, db: Session = Depends(obtenir_session)):
    """Récupérer les leçons d'un cours."""
    lessons = CourseService.get_lessons(db, course_id)
    return [
        {
            "id": lesson.id,
            "cours_id": lesson.cours_id,
            "titre": lesson.titre,
            "ordre": lesson.ordre,
            "contenu_texte": lesson.contenu_texte,
            "duree_estimee": lesson.duree_estimee,
            "statut": lesson.statut
        }
        for lesson in lessons
    ]


@router.post("/{course_id}/lessons", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def add_lesson(
    course_id: str,
    lesson_data: LessonCreate,
    db: Session = Depends(obtenir_session)
):
    """Ajouter une leçon à un cours."""
    try:
        lesson = CourseService.add_lesson(db, course_id, lesson_data)
        return {
            "id": lesson.id,
            "cours_id": lesson.cours_id,
            "titre": lesson.titre,
            "ordre": lesson.ordre,
            "contenu_texte": lesson.contenu_texte,
            "duree_estimee": lesson.duree_estimee,
            "statut": lesson.statut
        }
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erreur lors de l'ajout de la leçon: {str(e)}")


@router.put("/{course_id}/lessons/{lesson_id}", dependencies=[Depends(allow_manager)])
def update_lesson(
    course_id: str,
    lesson_id: str,
    lesson_data: dict[str, Any],
    db: Session = Depends(obtenir_session)
):
    """Mettre à jour une leçon."""
    lesson = CourseService.update_lesson(db, lesson_id, lesson_data)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leçon introuvable")
    return {
        "id": lesson.id,
        "cours_id": lesson.cours_id,
        "titre": lesson.titre,
        "ordre": lesson.ordre,
        "contenu_texte": lesson.contenu_texte,
        "duree_estimee": lesson.duree_estimee,
        "statut": lesson.statut
    }


@router.delete("/{course_id}/lessons/{lesson_id}", dependencies=[Depends(allow_manager)])
def delete_lesson(course_id: str, lesson_id: str, db: Session = Depends(obtenir_session)):
    """Supprimer une leçon."""
    success = CourseService.delete_lesson(db, lesson_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leçon introuvable")
    return {"message": "Leçon supprimée avec succès"}
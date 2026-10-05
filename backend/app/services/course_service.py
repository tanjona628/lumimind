from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Course, Fonction, Lesson, LigneProduction, Plan, Processus, User
from app.schemas.entities import CourseCreate, LessonCreate


class CourseService:
    """Service pour la gestion des cours."""

    STATUT_BROUILLON = "BROUILLON"

    @staticmethod
    def _validate_course_references(db: Session, course_data: CourseCreate) -> None:
        processus = db.get(Processus, course_data.processus_id)
        if not processus:
            raise ValueError(f"Processus avec ID {course_data.processus_id} introuvable")

        if (
            processus.libelle.strip().casefold() == "production"
            and not all((course_data.ligne_id, course_data.plan_id, course_data.fonction_id))
        ):
            raise ValueError("La ligne, le plan et la fonction sont obligatoires pour Production")

        if course_data.ligne_id:
            ligne = db.get(LigneProduction, course_data.ligne_id)
            if not ligne:
                raise ValueError(f"Ligne de production avec ID {course_data.ligne_id} introuvable")

        if course_data.plan_id:
            plan = db.get(Plan, course_data.plan_id)
            if not plan:
                raise ValueError(f"Plan avec ID {course_data.plan_id} introuvable")

        if course_data.fonction_id:
            fonction = db.get(Fonction, course_data.fonction_id)
            if not fonction:
                raise ValueError(f"Fonction avec ID {course_data.fonction_id} introuvable")

        if course_data.cree_par:
            user = db.get(User, course_data.cree_par)
            if not user:
                raise ValueError(f"Utilisateur avec ID {course_data.cree_par} introuvable")

    @staticmethod
    def create_course(db: Session, course_data: CourseCreate) -> Course:
        """Créer un nouveau cours."""
        CourseService._validate_course_references(db, course_data)

        course = Course(
            titre=course_data.titre,
            description=course_data.description,
            objectifs=course_data.objectifs,
            public_cible=course_data.public_cible,
            niveau=course_data.niveau,
            ton=course_data.ton,
            processus_id=course_data.processus_id,
            ligne_id=course_data.ligne_id,
            plan_id=course_data.plan_id,
            fonction_id=course_data.fonction_id,
            cree_par=course_data.cree_par,
            statut=CourseService.STATUT_BROUILLON,
        )

        db.add(course)
        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def get_course(db: Session, course_id: str) -> Optional[Course]:
        """Récupérer un cours par son ID."""
        return db.get(Course, course_id)

    @staticmethod
    def get_courses(db: Session, skip: int = 0, limit: int = 100) -> list[Course]:
        """Récupérer la liste des cours avec pagination."""
        statement = select(Course).offset(skip).limit(limit)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def get_courses_by_user(db: Session, user_id: str, skip: int = 0, limit: int = 100) -> list[Course]:
        """Récupérer les cours créés par un utilisateur."""
        statement = select(Course).where(Course.cree_par == user_id).offset(skip).limit(limit)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_course(db: Session, course_id: str, course_data: dict[str, Any]) -> Optional[Course]:
        """Mettre à jour un cours."""
        course = db.get(Course, course_id)
        if not course:
            return None

        for key, value in course_data.items():
            if hasattr(course, key) and value is not None:
                setattr(course, key, value)

        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def delete_course(db: Session, course_id: str) -> bool:
        """Supprimer un cours."""
        course = db.get(Course, course_id)
        if not course:
            return False

        db.delete(course)
        db.commit()
        return True

    @staticmethod
    def add_lesson(db: Session, course_id: str, lesson_data: LessonCreate) -> Lesson:
        """Ajouter une leçon à un cours."""
        course = db.get(Course, course_id)
        if not course:
            raise ValueError(f"Cours avec ID {course_id} introuvable")

        lesson = Lesson(
            cours_id=course_id,
            titre=lesson_data.titre,
            ordre=lesson_data.ordre,
            contenu_texte=lesson_data.contenu_texte,
            duree_estimee=lesson_data.duree_estimee,
            statut=CourseService.STATUT_BROUILLON,
        )

        db.add(lesson)
        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def get_lessons(db: Session, course_id: str) -> list[Lesson]:
        """Récupérer les leçons d'un cours."""
        statement = select(Lesson).where(Lesson.cours_id == course_id).order_by(Lesson.ordre)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_lesson(db: Session, lesson_id: str, lesson_data: dict[str, Any]) -> Optional[Lesson]:
        """Mettre à jour une leçon."""
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            return None

        for key, value in lesson_data.items():
            if hasattr(lesson, key) and value is not None:
                setattr(lesson, key, value)

        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def delete_lesson(db: Session, lesson_id: str) -> bool:
        """Supprimer une leçon."""
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            return False

        db.delete(lesson)
        db.commit()
        return True
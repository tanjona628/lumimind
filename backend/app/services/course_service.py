from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import (
    Course,
    CourseAssignment,
    CourseModule,
    Fonction,
    Lesson,
    LigneProduction,
    Plan,
    Processus,
    User,
)
from app.routers.ged.references import sync_reference
from app.schemas.cours import CourseUpdate, LessonUpdate
from app.schemas.entities import CourseCreate, LessonCreate


class CourseService:
    """Service pour la gestion des cours."""

    STATUT_BROUILLON = "BROUILLON"

    @staticmethod
    def _resolve_reference(
        db: Session,
        gpao: Session | None,
        model: type,
        key: str,
        source_id: str | None,
        parent: Processus | LigneProduction | Plan | None = None,
    ) -> Any | None:
        if source_id is None:
            return None

        reference = db.get(model, source_id)
        if reference is None:
            reference = db.scalar(select(model).where(model.source_gpao_id == source_id))

        if reference is None:
            if gpao is None:
                libelle = {
                    "processus": "Processus",
                    "ligne": "Ligne de production",
                    "plan": "Plan",
                    "fonction": "Fonction",
                }[key]
                raise ValueError(f"{libelle} avec ID {source_id} introuvable")
            reference = sync_reference(db, gpao, key, source_id, parent)
        elif parent is not None:
            foreign_key = {
                "ligne": "processus_id",
                "plan": "ligne_id",
                "fonction": "plan_id",
            }[key]
            if getattr(reference, foreign_key) != parent.id:
                raise ValueError(f"La référence {key} n'appartient pas au parent sélectionné")
        return reference

    @staticmethod
    def _validate_course_references(
        db: Session,
        course_data: CourseCreate,
        gpao: Session | None = None,
    ) -> tuple[str | None, str | None, str | None, str | None]:
        processus = CourseService._resolve_reference(db, gpao, Processus, "processus", course_data.processus_id)
        if not processus:
            raise ValueError(f"Processus avec ID {course_data.processus_id} introuvable")

        if (
            processus.libelle.strip().casefold() == "production"
            and not all((course_data.ligne_id, course_data.plan_id, course_data.fonction_id))
        ):
            raise ValueError("La ligne, le plan et la fonction sont obligatoires pour Production")

        if course_data.plan_id and not course_data.ligne_id:
            raise ValueError("Une ligne est obligatoire pour résoudre le plan sélectionné")
        if course_data.fonction_id and not course_data.plan_id:
            raise ValueError("Un plan est obligatoire pour résoudre la fonction sélectionnée")

        ligne = CourseService._resolve_reference(
            db, gpao, LigneProduction, "ligne", course_data.ligne_id, processus
        )
        plan = CourseService._resolve_reference(db, gpao, Plan, "plan", course_data.plan_id, ligne)
        fonction = CourseService._resolve_reference(
            db, gpao, Fonction, "fonction", course_data.fonction_id, plan
        )

        if course_data.cree_par:
            user = db.get(User, course_data.cree_par)
            if not user:
                raise ValueError(f"Utilisateur avec ID {course_data.cree_par} introuvable")

        return (
            course_data.cree_par,
            processus.id,
            ligne.id if ligne else None,
            plan.id if plan else None,
            fonction.id if fonction else None,
        )

    @staticmethod
    def create_course(
        db: Session,
        course_data: CourseCreate,
        gpao: Session | None = None,
        assignee: dict[str, str] | None = None,
        assignees: list[dict[str, str]] | None = None,
    ) -> Course:
        """Créer un nouveau cours."""
        auteur, processus_id, ligne_id, plan_id, fonction_id = CourseService._validate_course_references(
            db, course_data, gpao
        )

        resolved_assignees = assignees if assignees is not None else ([assignee] if assignee else [])
        primary_assignee = resolved_assignees[0] if resolved_assignees else None
        course = Course(
            titre=course_data.titre,
            description=course_data.description,
            objectifs=course_data.objectifs,
            public_cible=course_data.public_cible,
            niveau=course_data.niveau,
            ton=course_data.ton,
            pdf_url=course_data.pdf_url,
            processus_id=processus_id,
            ligne_id=ligne_id,
            plan_id=plan_id,
            fonction_id=fonction_id,
            assignation_id=primary_assignee["id"] if primary_assignee else None,
            assignation_matricule=primary_assignee["matricule"] if primary_assignee else None,
            assignation_nom=primary_assignee["nom"] if primary_assignee else None,
            cree_par=auteur,
            statut=CourseService.STATUT_BROUILLON,
            assignations=[
                CourseAssignment(
                    utilisateur_id=assignee_data["id"],
                    matricule=assignee_data["matricule"],
                    nom=assignee_data["nom"],
                )
                for assignee_data in resolved_assignees
            ],
        )

        for module_data in course_data.modules:
            module = CourseModule(
                titre=module_data.titre,
                ordre=module_data.ordre,
                course=course,
            )
            for lesson_order, lesson_data in enumerate(module_data.lecons, start=1):
                module.lecons.append(
                    Lesson(
                        titre=lesson_data.titre,
                        ordre=lesson_order,
                        contenu_texte=lesson_data.contenu_texte,
                        duree_estimee=lesson_data.duree_estimee,
                        statut=CourseService.STATUT_BROUILLON,
                        course=course,
                    )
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
    def get_lessons(db: Session, course_id: str) -> list[Lesson]:
        """Récupérer les leçons d'un cours."""
        statement = select(Lesson).where(Lesson.cours_id == course_id).order_by(Lesson.ordre)
        return list(db.execute(statement).scalars().all())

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
    def update_course(
        db: Session,
        course_id: str,
        course_data: CourseUpdate,
        assignee: dict[str, str] | None = None,
        assignation_demandee: bool = False,
        assignees: list[dict[str, str]] | None = None,
    ) -> Optional[Course]:
        """Mettre à jour un cours."""
        course = db.get(Course, course_id)
        if not course:
            return None

        update_values = course_data.model_dump(
            exclude_unset=True, exclude={"assignation_id", "assignation_ids", "statut"}
        )
        for key, value in update_values.items():
            if hasattr(course, key):
                setattr(course, key, value)

        if assignation_demandee:
            resolved_assignees = assignees if assignees is not None else ([assignee] if assignee else [])
            primary_assignee = resolved_assignees[0] if resolved_assignees else None
            course.assignation_id = primary_assignee["id"] if primary_assignee else None
            course.assignation_matricule = primary_assignee["matricule"] if primary_assignee else None
            course.assignation_nom = primary_assignee["nom"] if primary_assignee else None
            course.assignations = [
                CourseAssignment(
                    utilisateur_id=assignee_data["id"],
                    matricule=assignee_data["matricule"],
                    nom=assignee_data["nom"],
                )
                for assignee_data in resolved_assignees
            ]

        if (update_values or assignation_demandee) and course.statut in {
            "SOUMIS_N1",
            "VALIDE_N1",
            "CORRECTION_REQUISE",
        }:
            course.statut = "BROUILLON"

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
    def update_lesson(db: Session, lesson_id: str, lesson_data: LessonUpdate) -> Optional[Lesson]:
        """Mettre à jour une leçon."""
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            return None

        for key, value in lesson_data.model_dump(exclude_none=True).items():
            if hasattr(lesson, key):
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
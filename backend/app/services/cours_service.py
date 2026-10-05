"""Règles métier autour des cours."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.cours import Course
from app.models.plpf import Fonction, LigneProduction, Plan, Processus
from app.schemas.cours import CourseCreate

REFERENCES = (
    (Processus, "processus_id", "Processus"),
    (LigneProduction, "ligne_id", "Ligne de production"),
    (Plan, "plan_id", "Plan"),
    (Fonction, "fonction_id", "Fonction"),
)


def _verifier_references(db: Session, course_data: CourseCreate) -> str:
    """Vérifie que les 4 niveaux PLPF existent et renvoie l'identifiant de l'auteur."""
    for model, champ, libelle in REFERENCES:
        identifiant = getattr(course_data, champ)
        if db.get(model, identifiant) is None:
            raise ValueError(f"{libelle} avec ID {identifiant} introuvable")

    auteur = course_data.cree_par
    if not auteur:
        raise ValueError("L'auteur du cours est obligatoire")
    return auteur


class CourseService:
    @staticmethod
    def create_course(db: Session, course_data: CourseCreate) -> Course:
        auteur = _verifier_references(db, course_data)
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
            cree_par=auteur,
            statut="BROUILLON",
        )
        db.add(course)
        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def get_course(db: Session, course_id: str) -> Course | None:
        return db.get(Course, course_id)

    @staticmethod
    def get_courses(db: Session, skip: int = 0, limit: int = 100) -> list[Course]:
        statement = select(Course).offset(skip).limit(limit)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def get_courses_by_user(
        db: Session,
        user_id: str,
        skip: int = 0,
        limit: int = 100,
    ) -> list[Course]:
        statement = (
            select(Course).where(Course.cree_par == user_id).offset(skip).limit(limit)
        )
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_course(
        db: Session,
        course_id: str,
        course_data: dict[str, Any],
    ) -> Course | None:
        course = db.get(Course, course_id)
        if course is None:
            return None
        _appliquer(course, course_data)
        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def delete_course(db: Session, course_id: str) -> bool:
        course = db.get(Course, course_id)
        if course is None:
            return False
        db.delete(course)
        db.commit()
        return True


def _appliquer(entite: Any, valeurs: dict[str, Any]) -> None:
    for champ, valeur in valeurs.items():
        if hasattr(entite, champ) and valeur is not None:
            setattr(entite, champ, valeur)

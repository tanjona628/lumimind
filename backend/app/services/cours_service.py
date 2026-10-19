"""Règles métier autour des cours."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Fonction, LigneProduction, Plan, Processus
from app.models.cours import Course, CourseModule, Lesson
from app.services.plpf_references import sync_reference
from app.schemas.cours import CourseCreate

def _resoudre_reference(
    db: Session,
    gpao: Session | None,
    model: type,
    key: str,
    source_id: str,
    parent: Processus | LigneProduction | Plan | None = None,
) -> Any:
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


def _verifier_references(
    db: Session, course_data: CourseCreate, gpao: Session | None
) -> tuple[str, str, str | None, str | None, str | None]:
    """Résout les IDs GPAO en IDs locaux et renvoie aussi l'auteur du cours."""
    processus = _resoudre_reference(
        db, gpao, Processus, "processus", course_data.processus_id
    )

    production = processus.libelle.strip().casefold() == "production"
    if production and not all((course_data.ligne_id, course_data.plan_id, course_data.fonction_id)):
        raise ValueError("La ligne, le plan et la fonction sont obligatoires pour Production")

    if course_data.plan_id and not course_data.ligne_id:
        raise ValueError("Une ligne est obligatoire pour résoudre le plan sélectionné")
    if course_data.fonction_id and not course_data.plan_id:
        raise ValueError("Un plan est obligatoire pour résoudre la fonction sélectionnée")

    ligne = (
        _resoudre_reference(
            db, gpao, LigneProduction, "ligne", course_data.ligne_id, processus
        )
        if course_data.ligne_id
        else None
    )
    plan = (
        _resoudre_reference(db, gpao, Plan, "plan", course_data.plan_id, ligne)
        if course_data.plan_id
        else None
    )
    fonction = (
        _resoudre_reference(
            db, gpao, Fonction, "fonction", course_data.fonction_id, plan
        )
        if course_data.fonction_id
        else None
    )

    auteur = course_data.cree_par
    if not auteur:
        raise ValueError("L'auteur du cours est obligatoire")
    return (
        auteur,
        processus.id,
        ligne.id if ligne else None,
        plan.id if plan else None,
        fonction.id if fonction else None,
    )


class CourseService:
    @staticmethod
    def create_course(
        db: Session, course_data: CourseCreate, gpao: Session | None = None
    ) -> Course:
        auteur, processus_id, ligne_id, plan_id, fonction_id = _verifier_references(
            db, course_data, gpao
        )
        course = Course(
            titre=course_data.titre,
            description=course_data.description,
            objectifs=course_data.objectifs,
            public_cible=course_data.public_cible,
            niveau=course_data.niveau,
            ton=course_data.ton,
            processus_id=processus_id,
            ligne_id=ligne_id,
            plan_id=plan_id,
            fonction_id=fonction_id,
            cree_par=auteur,
            statut="BROUILLON",
        )

        for module_data in course_data.modules:
            module = CourseModule(titre=module_data.titre, ordre=module_data.ordre)
            course.modules.append(module)
            for lesson_order, lesson_data in enumerate(module_data.lecons, start=1):
                Lesson(
                    titre=lesson_data.titre,
                    ordre=lesson_order,
                    contenu_texte=lesson_data.contenu_texte,
                    duree_estimee=lesson_data.duree_estimee,
                    statut="BROUILLON",
                    course=course,
                    module=module,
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

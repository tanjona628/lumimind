"""Règles métier autour des leçons d'un cours."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.cours import Course, Lesson
from app.schemas.cours import LessonCreate, LessonUpdate


class LessonService:
    @staticmethod
    def add_lesson(db: Session, course_id: str, lesson_data: LessonCreate) -> Lesson:
        if db.get(Course, course_id) is None:
            raise ValueError(f"Cours avec ID {course_id} introuvable")

        lesson = Lesson(
            cours_id=course_id,
            titre=lesson_data.titre,
            ordre=lesson_data.ordre,
            contenu_texte=lesson_data.contenu_texte,
            duree_estimee=lesson_data.duree_estimee,
            statut="BROUILLON",
        )
        db.add(lesson)
        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def get_lessons(db: Session, course_id: str) -> list[Lesson]:
        statement = (
            select(Lesson).where(Lesson.cours_id == course_id).order_by(Lesson.ordre)
        )
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_lesson(
        db: Session,
        lesson_id: str,
        lesson_data: LessonUpdate,
    ) -> Lesson | None:
        lesson = db.get(Lesson, lesson_id)
        if lesson is None:
            return None
        for champ, valeur in lesson_data.model_dump(exclude_none=True).items():
            if hasattr(lesson, champ):
                setattr(lesson, champ, valeur)
        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def delete_lesson(db: Session, lesson_id: str) -> bool:
        lesson = db.get(Lesson, lesson_id)
        if lesson is None:
            return False
        db.delete(lesson)
        db.commit()
        return True

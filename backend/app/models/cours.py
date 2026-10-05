"""Compatibilité historique : les modèles de cours sont définis dans entities.py."""

from app.models.entities import Course, CourseGeneration, CourseModule, CourseValidation, Lesson

__all__ = ["Course", "CourseGeneration", "CourseModule", "CourseValidation", "Lesson"]

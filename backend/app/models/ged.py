"""Compatibilité historique : les GED et leurs relations sont définis dans entities.py."""

from app.models.entities import CourseDocument, Document, DocumentHistory, DocumentVersion, LessonDocument

__all__ = ["CourseDocument", "Document", "DocumentHistory", "DocumentVersion", "LessonDocument"]

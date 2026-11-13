from __future__ import annotations

from html.parser import HTMLParser
from typing import Any

from fastapi import HTTPException

from app.models.entities import Course, CourseModule, Lesson

MAX_QUIZ_CONTEXT_CHARACTERS = 24_000
_BLOCK_TAGS = {
    "address",
    "article",
    "blockquote",
    "br",
    "dd",
    "div",
    "dl",
    "dt",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "li",
    "ol",
    "p",
    "pre",
    "section",
    "table",
    "td",
    "th",
    "tr",
    "ul",
}


class _TextContentParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._ignored_tags: list[str] = []

    def handle_starttag(self, tag: str, _attrs: list[tuple[str, str | None]]) -> None:
        if self._ignored_tags:
            if tag == self._ignored_tags[-1]:
                self._ignored_tags.append(tag)
            return
        if tag in {"script", "style"}:
            self._ignored_tags.append(tag)
        elif tag in _BLOCK_TAGS:
            self.parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if self._ignored_tags:
            if tag == self._ignored_tags[-1]:
                self._ignored_tags.pop()
            return
        if tag in _BLOCK_TAGS:
            self.parts.append(" ")

    def handle_data(self, data: str) -> None:
        if not self._ignored_tags:
            self.parts.append(data)


def _plain_text(value: str | None) -> str:
    if not value:
        return ""
    parser = _TextContentParser()
    parser.feed(value)
    parser.close()
    return " ".join("".join(parser.parts).split())


def build_module_quiz_context(course: Course, module: CourseModule) -> dict[str, Any]:
    sources: list[dict[str, Any]] = []
    total_characters = 0

    def append_source(
        source_id: str,
        source_type: str,
        title: str,
        content: str | None,
        hierarchy: str,
        parent_id: str | None = None,
    ) -> None:
        nonlocal total_characters
        text = _plain_text(content)
        total_characters += len(text)
        if total_characters > MAX_QUIZ_CONTEXT_CHARACTERS:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Le contenu textuel de ce module dépasse la limite de génération "
                    f"({MAX_QUIZ_CONTEXT_CHARACTERS} caractères). Réduisez-le ou générez "
                    "le quiz à partir d’un module plus petit."
                ),
            )
        sources.append(
            {
                "id": source_id,
                "type": source_type,
                "title": title,
                "parent_id": parent_id,
                "hierarchy": hierarchy,
                "text": text,
            }
        )

    append_source(module.id, "module", module.titre, module.contenu_texte, module.titre)

    def append_lessons(
        lessons: list[Lesson],
        ancestors: list[str],
        parent_id: str | None = None,
    ) -> None:
        for lesson in sorted(lessons, key=lambda item: item.ordre):
            hierarchy_parts = [*ancestors, lesson.titre]
            append_source(
                lesson.id,
                "chapitre" if parent_id is None else "sous_chapitre",
                lesson.titre,
                lesson.contenu_texte,
                " > ".join(hierarchy_parts),
                parent_id,
            )
            append_lessons(lesson.sous_chapitres, hierarchy_parts, lesson.id)

    append_lessons(
        [lesson for lesson in module.lecons if lesson.parent_id is None],
        [module.titre],
    )

    if not any(source["text"] for source in sources):
        raise HTTPException(
            status_code=422,
            detail="Ce module ne contient aucun texte pédagogique exploitable pour la génération.",
        )

    return {
        "module_id": module.id,
        "module_title": module.titre,
        "course_id": course.id,
        "course_title": course.titre,
        "sources": sources,
    }

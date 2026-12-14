from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from html.parser import HTMLParser
from typing import Any

from fastapi import HTTPException

from app.models.entities import Course, CourseModule, Lesson

MAX_QUIZ_CONTEXT_CHARACTERS = 16_000
MAX_RETRIEVED_CONTEXT_CHARACTERS = 16_000
QUIZ_CONTEXT_CHUNK_CHARACTERS = 1_200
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
_STOPWORDS = {
    "ainsi", "alors", "au", "aucun", "aussi", "autre", "aux", "avec", "avoir",
    "bon", "car", "ce", "cela", "ces", "ceux", "chaque", "ci", "comme", "comment",
    "dans", "de", "des", "du", "elle", "elles", "en", "encore", "est", "et", "eux",
    "faire", "fait", "fois", "font", "hors", "ici", "il", "ils", "je", "juste",
    "la", "le", "les", "leur", "leurs", "lors", "lui", "ma", "mais", "me", "meme",
    "mes", "moi", "mon", "ne", "ni", "nos", "notre", "nous", "on", "ou", "par",
    "pas", "peu", "peut", "plupart", "pour", "pourquoi", "quand", "que", "quel",
    "quelle", "quelles", "quels", "qui", "sa", "sans", "se", "sera", "ses", "si",
    "soi", "soit", "son", "sont", "sous", "sur", "ta", "tandis", "te", "tel",
    "telle", "tes", "toi", "ton", "tous", "tout", "tres", "tu", "un", "une",
    "vos", "votre", "vous", "the", "and", "for", "from", "that", "this", "with",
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


def _tokens(value: str) -> list[str]:
    normalized = unicodedata.normalize("NFKD", value.casefold())
    ascii_text = "".join(character for character in normalized if not unicodedata.combining(character))
    return [
        token
        for token in re.findall(r"[a-z0-9]+", ascii_text)
        if len(token) > 2 and token not in _STOPWORDS
    ]


def _split_long_text(text: str, max_characters: int) -> list[str]:
    chunks: list[str] = []
    current: list[str] = []
    current_length = 0

    def flush() -> None:
        nonlocal current, current_length
        if current:
            chunks.append(" ".join(current))
            current = []
            current_length = 0

    sentences = re.split(r"(?<=[.!?;:])\s+", text)
    for sentence in sentences:
        words = sentence.split()
        for word in words:
            if len(word) > max_characters:
                flush()
                chunks.extend(
                    word[index:index + max_characters]
                    for index in range(0, len(word), max_characters)
                )
                continue
            added_length = len(word) + (1 if current else 0)
            if current_length + added_length > max_characters:
                flush()
            current.append(word)
            current_length += len(word) + (1 if len(current) > 1 else 0)
    flush()
    return chunks


def _retrieve_sources(
    sources: list[dict[str, Any]],
    query: str,
    max_characters: int,
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for source_index, source in enumerate(sources):
        chunks = _split_long_text(source["text"], QUIZ_CONTEXT_CHUNK_CHARACTERS)
        for chunk_index, text in enumerate(chunks):
            candidate_id = (
                source["id"]
                if len(chunks) == 1
                else f"{source['id']}:chunk:{chunk_index + 1}"
            )
            terms = _tokens(
                f"{source['title']} {source['hierarchy']} {text}"
            )
            candidates.append(
                {
                    "id": candidate_id,
                    "source_id": source["id"],
                    "source": source,
                    "source_index": source_index,
                    "chunk_index": chunk_index,
                    "text": text,
                    "terms": terms,
                    "term_set": set(terms),
                }
            )

    if not candidates:
        return []

    document_frequency: Counter[str] = Counter()
    for candidate in candidates:
        document_frequency.update(candidate["term_set"])

    document_count = len(candidates)
    average_length = max(
        1,
        sum(len(candidate["terms"]) for candidate in candidates) // document_count,
    )
    inverse_document_frequency = {
        term: math.log(1 + (document_count - frequency + 0.5) / (frequency + 0.5))
        for term, frequency in document_frequency.items()
    }
    query_terms = set(_tokens(query))
    relevance_scores: list[float] = []
    for candidate in candidates:
        term_frequencies = Counter(candidate["terms"])
        length = len(candidate["terms"])
        bm25 = 0.0
        for term in query_terms:
            frequency = term_frequencies[term]
            if not frequency:
                continue
            inverse_frequency = inverse_document_frequency[term]
            bm25 += inverse_frequency * (
                frequency * 2.5
                / (frequency + 1.5 * (1 - 0.75 + 0.75 * length / average_length))
            )
        salience = sum(
            inverse_document_frequency[term]
            for term in candidate["term_set"]
        ) / math.sqrt(max(length, 1))
        relevance_scores.append(bm25 + 0.15 * salience)

    max_relevance = max(relevance_scores, default=0.0) or 1.0
    for candidate, relevance in zip(candidates, relevance_scores):
        candidate["relevance"] = relevance / max_relevance

    remaining = set(range(len(candidates)))
    selected_indices: list[int] = []
    selected_source_counts: Counter[str] = Counter()
    selected_characters = 0
    while remaining:
        best_index: int | None = None
        best_score = float("-inf")
        for index in remaining:
            candidate = candidates[index]
            character_count = len(candidate["text"])
            if selected_characters + character_count > max_characters:
                continue
            overlap = max(
                (
                    len(candidate["term_set"] & candidates[selected]["term_set"])
                    / max(len(candidate["term_set"] | candidates[selected]["term_set"]), 1)
                    for selected in selected_indices
                ),
                default=0.0,
            )
            source_count = selected_source_counts[candidate["source_id"]]
            score = (
                0.65 * candidate["relevance"]
                + 0.25 * (1 - overlap)
                + 0.10 / (source_count + 1)
            )
            if score > best_score:
                best_index = index
                best_score = score

        if best_index is None:
            break
        candidate = candidates[best_index]
        selected_indices.append(best_index)
        selected_source_counts[candidate["source_id"]] += 1
        selected_characters += len(candidate["text"])
        remaining.remove(best_index)

    selected = [candidates[index] for index in selected_indices]
    selected.sort(key=lambda candidate: (candidate["source_index"], candidate["chunk_index"]))
    return [
        {
            **candidate["source"],
            "id": candidate["id"],
            "text": candidate["text"],
        }
        for candidate in selected
    ]


def build_module_quiz_context(
    course: Course,
    module: CourseModule,
    retrieval_query: str = "",
    question_count: int = 5,
) -> dict[str, Any]:
    sources: list[dict[str, Any]] = []

    def append_source(
        source_id: str,
        source_type: str,
        title: str,
        content: str | None,
        hierarchy: str,
        parent_id: str | None = None,
    ) -> None:
        text = _plain_text(content)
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

    context_budget = min(
        MAX_QUIZ_CONTEXT_CHARACTERS,
        max(4_000, question_count * 2_400),
    )
    query = " ".join(
        [
            course.titre,
            module.titre,
            retrieval_query,
            "définition principe règle étape procédure cause conséquence rôle objectif "
            "exemple risque méthode résultat indicateur",
        ]
    )
    retrieved_sources = _retrieve_sources(
        sources,
        query,
        min(context_budget, MAX_RETRIEVED_CONTEXT_CHARACTERS),
    )

    return {
        "module_id": module.id,
        "module_title": module.titre,
        "course_id": course.id,
        "course_title": course.titre,
        "sources": retrieved_sources,
    }

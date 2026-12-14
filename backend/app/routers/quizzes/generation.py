from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from sqlalchemy.orm import Session

from app.core.base import obtenir_session

from app.dependencies import get_roles

from app.config import settings

from app.models.entities import Course, CourseModule, User

from app.routers.courses.dependencies import current_user

from app.routers.courses.cours import verifier_course_editor

from app.schemas.entities import QuizGenerationDraft, QuizGenerationRequest

from app.services.assessments.quiz.generation_context import build_module_quiz_context

from app.services.assessments.quiz.generation import generate_quiz_draft

from .dependencies import allow_manager

from app.services.assessments.quiz.validation import _validate_quiz_settings



router = APIRouter()

@router.get("/generation-config", dependencies=[Depends(allow_manager)])
def quiz_generation_config() -> dict[str, str]:
    return {"provider": "Groq", "model": settings.groq_model}

@router.post(
    "/generer",
    response_model=QuizGenerationDraft,
    dependencies=[Depends(allow_manager)],
)
def generate_quiz(
    request: QuizGenerationRequest,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizGenerationDraft:
    course = db.get(Course, request.cours_id)
    module = db.get(CourseModule, request.module_id)
    if course is None or module is None or module.cours_id != course.id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")
    verifier_course_editor(course.id, db, user, roles)

    context = build_module_quiz_context(
        course,
        module,
        retrieval_query=" ".join(
            [request.titre, request.difficulte, *request.types_question]
        ),
        question_count=request.nombre_questions,
    )
    draft = generate_quiz_draft(request, context)
    try:
        _validate_quiz_settings(draft.settings, [question.model_dump() for question in draft.questions])
    except HTTPException as error:
        raise HTTPException(
            status_code=502,
            detail="Une question générée ne respecte pas les règles du quiz. Relancez la génération.",
        ) from error
    return draft

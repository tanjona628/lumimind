from fastapi import APIRouter

from app.services.assessments.quiz.access import (
    _ensure_attempts_remaining,
    _quiz_currently_available,
    _quiz_has_access,
)
from app.services.assessments.quiz.representation import (
    _public_questions,
    _read_quiz,
)
from app.services.assessments.quiz.scoring import (
    _feedback_incorrect_avec_bonne_reponse,
    _form_field_is_correct,
    _form_field_results,
    _format_tracking_answer,
    _format_tracking_correct_answer,
    _question_earned_points,
    _question_is_correct,
    _quiz_question_points,
    _quiz_question_tracking,
    _score_quiz,
    _tracking_option_labels,
)
from app.services.assessments.quiz.tracking import (
    _effective_question_tracking,
    _effective_quiz_grade,
    _utc_naive_datetime,
)
from app.services.assessments.quiz.validation import (
    QUESTION_TYPES,
    _canonical_request,
    _create_quiz,
    _date_setting,
    _normalize_legacy_question,
    _resolve_quiz_assignments,
    _user_id,
    _validate_availability,
    _validate_module,
    _validate_quiz_settings,
    _verifier_editeur_quiz,
)
from .generation import router as quiz_generation_router
from .management import router as quiz_management_router
from .media import router as quiz_media_router
from .participation import router as quiz_participation_router
from .tracking import router as quiz_tracking_router

router = APIRouter(prefix="/api/quizzes", tags=["Quiz"])
router.include_router(quiz_media_router)
router.include_router(quiz_generation_router)
router.include_router(quiz_management_router)
router.include_router(quiz_tracking_router)
router.include_router(quiz_participation_router)

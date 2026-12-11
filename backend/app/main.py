import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import OperationalError, ProgrammingError

from app.config import settings
from app.core.base import sessionLocale
from app.routers import courses, manager, parametrage, quizzes, surveys, tests_evaluation, user
from app.services.assessments.assessment_publication_service import publish_due_assessments
from app.services.assessments.quiz_attempt_service import finaliser_tentatives_quiz_expirees
from app.services.assessments.quiz_publication_service import (
    publish_due_quizzes,
    unpublish_expired_quizzes,
)
from app.services.courses.course_publication_service import publish_due_courses
from app.services.storage.object_storage import verify_storage_ready

logger = logging.getLogger(__name__)


def _migration_schema_missing(error: Exception) -> bool:
    original = getattr(error, "orig", None)
    if getattr(original, "pgcode", None) == "42703":
        return True
    message = str(original or error).lower()
    return "no such column" in message or "does not exist" in message


async def _publier_cours_programmes() -> None:
    avertissement_migration_emis = False
    while True:
        await asyncio.sleep(30)

        try:
            with sessionLocale() as db:
                publish_due_courses(db)
                publish_due_assessments(db)
                publish_due_quizzes(db)
                unpublish_expired_quizzes(db)
                finaliser_tentatives_quiz_expirees(db)
            avertissement_migration_emis = False
        except (OperationalError, ProgrammingError) as error:
            if _migration_schema_missing(error):
                if not avertissement_migration_emis:
                    logger.error(
                        "La planification des publications est indisponible : la migration "
                        "la dernière migration n'est pas appliquée sur DATABASE_URL. "
                        "Depuis backend/, exécutez « python -m alembic upgrade head » "
                        "avec la même configuration DATABASE_URL."
                    )
                    avertissement_migration_emis = True
            else:
                logger.exception("Impossible de publier les cours programmés.")
        except Exception:
            logger.exception("Impossible de publier les cours programmés.")


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        verify_storage_ready()
    except (BotoCoreError, ClientError, RuntimeError, ValueError):
        logger.exception(
            "MinIO est indisponible au démarrage. L’API démarre quand même; "
            "les opérations nécessitant le stockage échoueront tant qu’il ne sera pas rétabli."
        )
    parametrage.precharger_tables()
    scheduler = asyncio.create_task(_publier_cours_programmes())
    try:
        yield
    finally:
        scheduler.cancel()
        with suppress(asyncio.CancelledError):
            await scheduler


app = FastAPI(title="LUMINESS API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)

for router in (
    manager.router,
    user.router,
    parametrage.router,
    courses.router,
    quizzes.router,
    surveys.router,
    tests_evaluation.router,
):
    app.include_router(router)

@app.get("/api/sante")
def health_check() -> dict[str, str]:
    return {"statut": "ok"}

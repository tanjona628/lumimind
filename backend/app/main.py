from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import courses, document_editor, ged, manager, parametrage, quizzes, surveys, user

@asynccontextmanager
async def lifespan(_: FastAPI):
    parametrage.precharger_tables()
    yield


app = FastAPI(title="LUMINESS API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in (
    manager.router,
    user.router,
    parametrage.router,
    courses.router,
    quizzes.router,
    surveys.router,
    ged.router,
    document_editor.router,
):
    app.include_router(router)

@app.get("/api/sante")
def health_check() -> dict[str, str]:
    return {"statut": "ok"}

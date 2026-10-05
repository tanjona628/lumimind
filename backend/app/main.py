from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import courses, ged, manager as admin, parametrage, user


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

app.include_router(admin.router)
app.include_router(user.router)
app.include_router(parametrage.router)
app.include_router(ged.router)
app.include_router(courses.router)


@app.get("/api/sante")
def health_check():
    return {"statut": "ok"}

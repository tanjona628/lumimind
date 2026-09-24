from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.routers import ged, manager as admin, parametrage, user

app = FastAPI(title="LUMINESS API")

# Configuration CORS pour Angular
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from app.routers import manager as admin, user

app.include_router(admin.router)
app.include_router(user.router)
app.include_router(parametrage.router)
app.include_router(ged.router)


@app.on_event("startup")
def precharger_parametrage() -> None:
    parametrage.precharger_tables()


@app.get("/api/sante")
def health_check():
    return {"statut": "ok"}

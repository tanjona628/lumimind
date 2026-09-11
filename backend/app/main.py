from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import parametres
from app.core.securite import obtenir_utilisateur_connecte
from app.routers import cours, evaluation, sondage, inscription, generation_ia

app = FastAPI(
    title="LumiMind",
    description="API LumiMind",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=parametres.origines_cors,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

dependance_auth = [Depends(obtenir_utilisateur_connecte)]

app.include_router(cours.router, prefix="/api/cours", tags=["Cours"], dependencies=dependance_auth)
app.include_router(evaluation.router, prefix="/api/evaluations", tags=["Evaluations"], dependencies=dependance_auth)
app.include_router(sondage.router, prefix="/api/sondages", tags=["Sondages"], dependencies=dependance_auth)
app.include_router(inscription.router, prefix="/api/inscriptions", tags=["Inscriptions"], dependencies=dependance_auth)
app.include_router(generation_ia.router, prefix="/api/generation-ia", tags=["Generation IA"], dependencies=dependance_auth)


@app.get("/api/sante", tags=["Sante"])
def controle_sante():
    return {"statut": "ok"}

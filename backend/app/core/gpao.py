from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from fastapi import HTTPException, status

from app.config import settings

gpao_engine = (
    create_engine(settings.gpao_database_url, pool_pre_ping=True)
    if settings.gpao_database_url
    else None
)
SessionGpao = (
    sessionmaker(bind=gpao_engine, autoflush=False, autocommit=False)
    if gpao_engine
    else None
)


def obtenir_session_gpao() -> Generator[Session, None, None]:
    if SessionGpao is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GPAO_DATABASE_URL n'est pas configuree dans Infisical.",
        )

    session = SessionGpao()
    try:
        yield session
    finally:
        session.close()


def obtenir_session_gpao_optionnelle() -> Generator[Session | None, None, None]:
    if SessionGpao is None:
        yield None
        return

    session = SessionGpao()
    try:
        yield session
    finally:
        session.close()

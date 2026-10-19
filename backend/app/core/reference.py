from collections.abc import Generator

from fastapi import HTTPException, status
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings

reference_engine = (
    create_engine(settings.reference_database_url, pool_pre_ping=True)
    if settings.reference_database_url
    else None
)
SessionReference = (
    sessionmaker(bind=reference_engine, autoflush=False, autocommit=False)
    if reference_engine
    else None
)


def obtenir_session_reference_optionnelle() -> Generator[Session | None, None, None]:
    if SessionReference is None:
        yield None
        return

    session = SessionReference()
    try:
        yield session
    finally:
        session.close()


def obtenir_session_reference() -> Generator[Session, None, None]:
    if SessionReference is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="REFERENCE_DATABASE_URL n'est pas configuree dans Infisical.",
        )

    session = SessionReference()
    try:
        yield session
    finally:
        session.close()
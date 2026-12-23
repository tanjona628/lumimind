from collections.abc import Generator

from fastapi import HTTPException, status
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.database import normalize_database_url

reference_database_url = settings.reference_database_url.strip()
if reference_database_url:
    if reference_database_url.startswith("postgresql"):
        reference_database_url = normalize_database_url(reference_database_url)
    reference_engine = create_engine(
        reference_database_url,
        pool_pre_ping=True,
        connect_args=(
            {"check_same_thread": False}
            if reference_database_url.startswith("sqlite")
            else {}
        ),
    )
else:
    reference_engine = None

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
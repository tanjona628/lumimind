import logging
from collections.abc import Callable

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import parametres
from app.core.database import normalize_database_url

logger = logging.getLogger(__name__)


def resolve_database_url(
    database_url: str,
    check_connection: Callable[[str], bool] | None = None,
) -> str:
    """Use SQLite for local development when a PostgreSQL URL is configured but unavailable."""
    candidate = (database_url or "").strip()
    if not candidate:
        return "sqlite:///./lumimind.db"
    if candidate.startswith("sqlite"):
        return candidate
    if not candidate.startswith("postgresql"):
        return candidate
    candidate = normalize_database_url(candidate)

    if check_connection is not None:
        return candidate if check_connection(candidate) else "sqlite:///./lumimind.db"

    try:
        engine = create_engine(candidate, pool_pre_ping=True)
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return candidate
    except Exception:
        logger.warning(
            "Base PostgreSQL indisponible sur %s. Repli automatique vers SQLite local.",
            candidate,
        )
        return "sqlite:///./lumimind.db"


default_database_url = resolve_database_url(parametres.database_url)

engine = create_engine(
    default_database_url,
    connect_args=(
        {"check_same_thread": False} if "sqlite" in default_database_url else {}
    ),
)
sessionLocale = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    """Classe de base pour SQLAlchemy."""


def obtenir_session():
    """Dependance FastAPI fournissant une session de base de donnees."""
    session = sessionLocale()
    try:
        yield session
    finally:
        session.close()

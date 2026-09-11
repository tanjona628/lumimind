from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import parametres

# Connexion a la base de donnees
engine = create_engine(parametres.database_url, connect_args={"check_same_thread": False} if "sqlite" in parametres.database_url else {})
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
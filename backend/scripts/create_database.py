"""Create the LumiMind database schema without dropping existing objects.

Examples:
    python scripts/create_database.py --database-url postgresql+psycopg2://user:password@host:5432/lumimind
    DATABASE_URL=... python scripts/create_database.py
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import parametres  # noqa: E402
from app.core.base import Base  # noqa: E402
from app.models import Role  # noqa: E402,F401
import app.models.entities  # noqa: E402,F401


DEFAULT_ROLES = ("manager", "superadmin", "apprenant", "validateur_n1", "validateur_n2")


def main() -> int:
    parser = argparse.ArgumentParser(description="Créer le schéma LumiMind via SQLAlchemy.")
    parser.add_argument(
        "--database-url",
        default=os.getenv("DATABASE_URL") or parametres.database_url,
        help="URL SQLAlchemy PostgreSQL, ou DATABASE_URL.",
    )
    parser.add_argument("--echo", action="store_true", help="Afficher le SQL exécuté.")
    args = parser.parse_args()

    if not args.database_url:
        parser.error("DATABASE_URL ou --database-url est obligatoire.")

    if args.database_url.startswith("sqlite"):
        print("Attention : la connexion cible est SQLite, pas PostgreSQL.")

    engine = create_engine(args.database_url, echo=args.echo, pool_pre_ping=True)
    print(f"Connexion à {engine.url.render_as_string(hide_password=True)}")
    Base.metadata.create_all(bind=engine, checkfirst=True)

    with Session(engine) as session:
        existing = {role.code for role in session.scalars(select(Role)).all()}
        for code in DEFAULT_ROLES:
            if code not in existing:
                session.add(Role(code=code))
        session.commit()

    print("Schéma LumiMind créé ou déjà présent. Aucune table existante n'a été supprimée.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

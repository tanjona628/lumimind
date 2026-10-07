from sqlalchemy import text

from app.core.base import engine

with engine.connect() as connection:
    print(f"URL: {engine.url}")
    print("Colonnes sondages:")
    print(
        connection.execute(
            text("SELECT column_name FROM information_schema.columns WHERE table_name='sondages' ORDER BY column_name")
        ).fetchall()
    )
    print("Migrations:")
    print(connection.execute(text("SELECT version_num FROM alembic_version")).fetchall())

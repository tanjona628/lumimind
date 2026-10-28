from sqlalchemy.engine import make_url


def normalize_database_url(database_url: str) -> str:
    """Select the PostgreSQL driver provided by the backend dependencies."""
    url = make_url(database_url)
    if url.drivername in {"postgresql", "postgresql+psycopg"}:
        url = url.set(drivername="postgresql+psycopg2")
    return url.render_as_string(hide_password=False)

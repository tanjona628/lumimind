from app.core.base import resolve_database_url


def test_postgres_unavailable_falls_back_to_sqlite():
    result = resolve_database_url(
        "postgresql://lumimind:lumimind@localhost:5432/lumimind",
        check_connection=lambda url: False,
    )

    assert result == "sqlite:///./lumimind.db"


def test_postgres_url_uses_installed_psycopg2_driver():
    result = resolve_database_url(
        "postgresql://lumimind:lumimind@localhost:5432/lumimind",
        check_connection=lambda url: True,
    )

    assert result.startswith("postgresql+psycopg2://")


def test_sqlite_url_is_kept_as_is():
    result = resolve_database_url("sqlite:///./lumimind.db")

    assert result == "sqlite:///./lumimind.db"

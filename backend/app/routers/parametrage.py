from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import MetaData, Table, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.gpao import SessionGpao, obtenir_session_gpao
from app.dependencies import RoleChecker

router = APIRouter(prefix="/api/parametrage", tags=["Paramétrage"])
allow_manager = RoleChecker(["manager", "superadmin"])

TABLES = {
    "processus": (
        "public",
        "processus",
        ("id",),
        ("libelle_processus", "libelle", "nom"),
    ),
    "lignes": ("geo", "ligne", ("id_ligne", "id"), ("libelle", "libelle_ligne", "nom")),
    "plans": ("geo", "plan", ("id_plan", "id"), ("libelle", "nom")),
    "fonctions": ("geo", "fonction", ("id_fonction", "id"), ("libelle", "nom")),
}
TABLE_METADATA = MetaData()
TABLE_CACHE: dict[str, Table] = {}


def _column_name(table: Table, candidates: tuple[str, ...]) -> str | None:
    columns = {column.name.lower(): column.name for column in table.columns}
    return next((columns[name] for name in candidates if name in columns), None)


def _read_table(
    session: Session,
    table_config: tuple[str, str, tuple[str, ...], tuple[str, ...]],
    parent_id: str | None = None,
    parent_candidates: tuple[str, ...] = (),
) -> list[dict[str, Any]]:
    schema, table_name, id_candidates, label_candidates = table_config
    table_key = f"{schema}.{table_name}"
    table = TABLE_CACHE.get(table_key)
    if table is None:
        table = Table(
            table_name, TABLE_METADATA, schema=schema, autoload_with=session.bind
        )
        TABLE_CACHE[table_key] = table
    id_column = _column_name(table, id_candidates) or next(iter(table.columns)).name
    label_column = _column_name(table, label_candidates) or id_column

    statement = select(
        table.c[id_column].label("id"), table.c[label_column].label("label")
    ).order_by(table.c[label_column])
    if parent_id and parent_candidates:
        parent_column = _column_name(table, parent_candidates)
        if parent_column:
            statement = statement.where(table.c[parent_column] == parent_id)

    return [dict(row) for row in session.execute(statement).mappings().all()]


def precharger_tables() -> None:
    if SessionGpao is None:
        return

    session = SessionGpao()
    try:
        for table_config in TABLES.values():
            _read_table(session, table_config)
    except (SQLAlchemyError, RuntimeError, StopIteration):
        # L'API retentera la réflexion lors de la première requête utile.
        TABLE_CACHE.clear()
    finally:
        session.close()


def _fetch(
    table_config: tuple[str, str, tuple[str, ...], tuple[str, ...]],
    parent_id: str | None = None,
    parent_candidates: tuple[str, ...] = (),
    session: Session = None,
) -> list[dict[str, Any]]:
    schema, table_name, _, _ = table_config
    try:
        return _read_table(session, table_config, parent_id, parent_candidates)
    except (SQLAlchemyError, RuntimeError, StopIteration) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Impossible de lire {schema}.{table_name} dans la base gpao.",
        ) from error


@router.get("/processus", dependencies=[Depends(allow_manager)])
def get_processus(session: Session = Depends(obtenir_session_gpao)):
    return _fetch(TABLES["processus"], session=session)


@router.get("/lignes-production", dependencies=[Depends(allow_manager)])
def get_lignes(
    processus_id: str = Query(...), session: Session = Depends(obtenir_session_gpao)
):
    return _fetch(
        TABLES["lignes"],
        processus_id,
        ("processus_id", "id_processus", "processus", "processus_code"),
        session,
    )


@router.get("/plans", dependencies=[Depends(allow_manager)])
def get_plans(
    ligne_id: str = Query(...), session: Session = Depends(obtenir_session_gpao)
):
    return _fetch(
        TABLES["plans"],
        ligne_id,
        ("ligne_id", "id_ligne", "ligne", "ligne_code"),
        session,
    )


@router.get("/fonctions", dependencies=[Depends(allow_manager)])
def get_fonctions(
    plan_id: str = Query(...), session: Session = Depends(obtenir_session_gpao)
):
    return _fetch(
        TABLES["fonctions"],
        plan_id,
        ("plan_id", "id_plan", "plan", "plan_code"),
        session,
    )

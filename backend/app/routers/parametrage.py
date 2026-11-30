from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import MetaData, String, Table, cast, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import SessionGpao, obtenir_session_gpao, obtenir_session_gpao_optionnelle
from app.dependencies import RoleChecker
from app.models.plpf import Processus
from app.services.integrations.plpf_references import ensure_administration_lines, sync_reference

router = APIRouter(prefix="/api/parametrage", tags=["Paramétrage"])
logger = logging.getLogger(__name__)
allow_manager = RoleChecker(["manager", "admin", "superadmin"])

VIEW_NAME = "vue_activite_geo"
VIEW_SCHEMA = "geo"
PROCESS_TABLE = "processus"
PROCESS_SCHEMA = "public"
OPTIONS = {
    "lignes": {
        "ids": ("id_ligne",),
        "labels": ("lib_ligne",),
        "parent_ids": (),
    },
    "plans": {
        "ids": ("id_plan",),
        "labels": ("lib_plan",),
        "parent_ids": ("id_ligne",),
    },
    "fonctions": {
        "ids": ("id_fonction",),
        "labels": ("lib_fonction",),
        "parent_ids": ("id_plan",),
    },
}
TABLE_METADATA = MetaData()
VIEW_CACHE: Table | None = None


def _column_name(table: Table, candidates: tuple[str, ...]) -> str | None:
    columns = {column.name.lower(): column.name for column in table.columns}
    return next((columns[name.lower()] for name in candidates if name.lower() in columns), None)


def _view(session: Session) -> Table:
    global VIEW_CACHE
    if VIEW_CACHE is None:
        try:
            VIEW_CACHE = Table(
                VIEW_NAME,
                TABLE_METADATA,
                schema=VIEW_SCHEMA,
                autoload_with=session.bind,
            )
        except SQLAlchemyError as error:
            logger.exception("Impossible d'inspecter la vue GPAO %s.%s", VIEW_SCHEMA, VIEW_NAME)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Vue GPAO « {VIEW_NAME} » inaccessible.",
            ) from error
    return VIEW_CACHE


def precharger_tables() -> None:
    if SessionGpao is None:
        return
    try:
        with SessionGpao() as session:
            _process_table(session)
            _view(session)
    except (HTTPException, SQLAlchemyError, RuntimeError):
        pass


def _process_table(session: Session) -> Table:
    cached_table = TABLE_METADATA.tables.get(f"{PROCESS_SCHEMA}.{PROCESS_TABLE}")
    if cached_table is not None:
        return cached_table
    try:
        return Table(
            PROCESS_TABLE,
            TABLE_METADATA,
            schema=PROCESS_SCHEMA,
            autoload_with=session.bind,
        )
    except SQLAlchemyError as error:
        logger.exception("Impossible d'inspecter la table GPAO %s.%s", PROCESS_SCHEMA, PROCESS_TABLE)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Référentiel GPAO « {PROCESS_SCHEMA}.{PROCESS_TABLE} » inaccessible.",
        ) from error


def _read_processes(session: Session) -> list[dict[str, str]]:
    process_table = _process_table(session)
    process_id = process_table.c.get("id")
    process_label = process_table.c.get("libelle_processus")
    if process_id is None or process_label is None:
        available_columns = ", ".join(process_table.c.keys())
        missing_columns = []
        if process_id is None:
            missing_columns.append("id")
        if process_label is None:
            missing_columns.append("libelle_processus")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"Colonnes absentes dans {PROCESS_SCHEMA}.{PROCESS_TABLE}: "
                f"{', '.join(missing_columns)}. "
                f"Colonnes disponibles: {available_columns or 'aucune'}."
            ),
        )
    statement = select(
        process_id.label("id"), process_label.label("label")
    ).where(
        process_id.is_not(None), process_label.is_not(None)
    ).distinct().order_by(process_label)
    try:
        return [
            {"id": str(row["id"]), "label": str(row["label"])}
            for row in session.execute(statement).mappings().all()
        ]
    except SQLAlchemyError as error:
        logger.exception("Impossible de lire le référentiel des processus GPAO")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Impossible de lire le référentiel des processus.",
        ) from error


def _read_options(
    session: Session,
    level: str,
    parent_id: str | None = None,
) -> list[dict[str, str]]:
    table = _view(session)
    config = OPTIONS[level]
    id_name = _column_name(table, config["ids"])
    label_name = _column_name(table, config["labels"])
    end_date_name = _column_name(table, ("date_fin",))
    if id_name is None or label_name is None or end_date_name is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Colonnes PLPF ou date_fin absentes de la vue GPAO « {VIEW_NAME} ».",
        )

    id_column = table.c[id_name]
    label_column = table.c[label_name]
    end_date_column = table.c[end_date_name]
    statement = select(
        id_column.label("id"), label_column.label("label")
    ).where(
        or_(end_date_column.is_(None), end_date_column >= func.current_date()),
        id_column.is_not(None),
        label_column.is_not(None),
    )

    parent_name = _column_name(table, config.get("parent_ids", ()))
    if parent_id is not None and parent_name is not None:
        statement = statement.where(table.c[parent_name] == parent_id)

    statement = statement.distinct().order_by(label_column)
    try:
        return [
            {"id": str(row["id"]), "label": str(row["label"])}
            for row in session.execute(statement).mappings().all()
        ]
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Impossible de lire le PLPF depuis la vue GPAO « {VIEW_NAME} ».",
        ) from error


def _read_production_lines(session: Session) -> list[dict[str, str]]:
    table = _view(session)
    id_name = _column_name(table, ("id_ligne",))
    label_name = _column_name(table, ("lib_ligne",))
    activity_type_name = _column_name(table, ("id_type_act",))
    if id_name is None or label_name is None or activity_type_name is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Colonnes de ligne ou id_type_act absentes de la vue GPAO « {VIEW_NAME} ».",
        )

    id_column = table.c[id_name]
    label_column = table.c[label_name]
    statement = (
        select(id_column.label("id"), label_column.label("label"))
        .where(
            table.c[activity_type_name] == "DP",
            id_column.is_not(None),
            label_column.is_not(None),
        )
        .distinct()
        .order_by(label_column)
    )
    try:
        return [
            {"id": str(row["id"]), "label": str(row["label"])}
            for row in session.execute(statement).mappings().all()
        ]
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Impossible de lire les lignes de production depuis « {VIEW_NAME} ».",
        ) from error


@router.get("/processus", dependencies=[Depends(allow_manager)])
def get_processus(session: Session = Depends(obtenir_session_gpao)):
    return _read_processes(session)


@router.get("/lignes-production", dependencies=[Depends(allow_manager)])
def get_lignes(
    processus_id: str = Query(...),
    session: Session | None = Depends(obtenir_session_gpao_optionnelle),
    db: Session = Depends(obtenir_session),
):
    processus_local = db.get(Processus, processus_id) or db.scalar(
        select(Processus).where(Processus.source_gpao_id == processus_id)
    )
    if processus_local and processus_local.libelle.strip().casefold() == "administration":
        try:
            return [
                {"id": ligne.id, "label": ligne.libelle}
                for ligne in ensure_administration_lines(db, processus_local)
            ]
        except SQLAlchemyError as error:
            db.rollback()
            logger.exception("Impossible de préparer les lignes locales Administration")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Impossible de charger les lignes du processus Administration.",
            ) from error

    if session is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La GPAO est nécessaire pour charger les lignes de ce processus.",
        )
    processus = next((item for item in _read_processes(session) if item["id"] == processus_id), None)
    if processus and processus["label"].strip().casefold() == "administration":
        try:
            processus_local = sync_reference(db, session, "processus", processus_id)
            return [
                {"id": ligne.id, "label": ligne.libelle}
                for ligne in ensure_administration_lines(db, processus_local)
            ]
        except SQLAlchemyError as error:
            db.rollback()
            logger.exception("Impossible de préparer les lignes locales Administration")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Impossible de charger les lignes du processus Administration.",
            ) from error
    if processus and processus["label"].strip().casefold() == "production":
        return _read_production_lines(session)
    return _read_options(session, "lignes", processus_id)


@router.get("/plans", dependencies=[Depends(allow_manager)])
def get_plans(
    ligne_id: str = Query(...), session: Session = Depends(obtenir_session_gpao)
):
    return _read_options(session, "plans", ligne_id)


@router.get("/fonctions", dependencies=[Depends(allow_manager)])
def get_fonctions(
    plan_id: str = Query(...), session: Session = Depends(obtenir_session_gpao)
):
    return _read_options(session, "fonctions", plan_id)

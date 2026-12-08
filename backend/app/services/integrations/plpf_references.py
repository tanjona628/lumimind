from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import MetaData, Table, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.plpf import Fonction, LigneProduction, Plan, Processus

# Each entry lists candidate GPAO column names; the first match is used.
REFERENCE_SPECS: dict[str, dict[str, Any]] = {
    "processus": {
        "schema": "public",
        "table": "processus",
        "ids": ("id",),
        "labels": ("libelle_processus", "libelle", "nom"),
        "codes": ("code", "code_processus"),
        "model": Processus,
        "parent": None,
        "parent_ids": (),
    },
    "ligne": {
        "schema": "geo",
        "table": "ligne",
        "ids": ("id_ligne", "id"),
        "labels": ("libelle", "libelle_ligne", "nom"),
        "codes": ("code", "code_ligne"),
        "model": LigneProduction,
        "parent": "processus",
        "parent_ids": ("processus_id", "id_processus", "processus", "processus_code"),
    },
    "plan": {
        "schema": "geo",
        "table": "plan",
        "ids": ("id_plan", "id"),
        "labels": ("libelle", "nom"),
        "codes": ("code", "code_plan"),
        "model": Plan,
        "parent": "ligne",
        "parent_ids": ("ligne_id", "id_ligne", "ligne", "ligne_code"),
    },
    "fonction": {
        "schema": "geo",
        "table": "fonction",
        "ids": ("id_fonction", "id"),
        "labels": ("libelle", "nom"),
        "codes": ("code", "code_fonction"),
        "model": Fonction,
        "parent": "plan",
        "parent_ids": ("plan_id", "id_plan", "plan", "plan_code"),
    },
}

CHILD_FOREIGN_KEY = {
    "ligne": "processus_id",
    "plan": "ligne_id",
    "fonction": "plan_id",
}

SOURCE_METADATA = MetaData()
SOURCE_TABLES: dict[str, Table] = {}
ADMINISTRATION_LINES = (
    ("LUMIMIND-ADMIN-APPROVISIONNEMENT", "Approvisionnement"),
    ("LUMIMIND-ADMIN-COMPTABILITE", "Comptabilité"),
    ("LUMIMIND-ADMIN-FACTURATION", "Facturation"),
)


def ensure_administration_lines(db: Session, processus: Processus) -> list[LigneProduction]:
    """Create the Administration line references locally and idempotently."""
    lignes: list[LigneProduction] = []
    for code, label in ADMINISTRATION_LINES:
        ligne = db.scalar(
            select(LigneProduction).where(
                LigneProduction.processus_id == processus.id,
                LigneProduction.code == code,
            )
        )
        if ligne is None:
            ligne = LigneProduction(
                processus_id=processus.id,
                source_gpao_id=code,
                code=code,
                libelle=label,
            )
            db.add(ligne)
        else:
            ligne.libelle = label
            ligne.actif = True
        lignes.append(ligne)
    db.commit()
    return lignes


def column_name(table: Table, candidates: tuple[str, ...]) -> str | None:
    columns = {column.name.lower(): column.name for column in table.columns}
    return next((columns[name] for name in candidates if name in columns), None)


def source_table(session: Session, key: str) -> Table:
    """Reflect a GPAO table on demand and reuse it."""
    spec = REFERENCE_SPECS[key]
    table_key = f"{spec['schema']}.{spec['table']}"
    cached = SOURCE_TABLES.get(table_key)
    if cached is not None:
        return cached
    try:
        table = Table(
            spec["table"],
            SOURCE_METADATA,
            schema=spec["schema"],
            autoload_with=session.bind,
        )
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=503, detail=f"Table GPAO « {key} » inaccessible."
        ) from error
    SOURCE_TABLES[table_key] = table
    return table


def source_record(session: Session, key: str, source_id: str) -> dict[str, Any]:
    """Read a GPAO row while accepting numeric or textual identifiers."""
    spec = REFERENCE_SPECS[key]
    table = source_table(session, key)

    id_column_name = column_name(table, spec["ids"])
    if id_column_name is None:
        raise HTTPException(status_code=503, detail=f"Colonne ID GPAO absente pour {key}.")

    id_column = table.c[id_column_name]
    try:
        source_value = id_column.type.python_type(source_id)
    except (AttributeError, NotImplementedError, TypeError, ValueError):
        source_value = source_id

    try:
        row = session.execute(
            select(table).where(id_column == source_value)
        ).mappings().first()
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=503,
            detail=f"Impossible de lire la référence {key} dans la base GPAO.",
        ) from error

    if row is None:
        raise HTTPException(
            status_code=400, detail=f"Référence {key} introuvable dans la GPAO."
        )
    return dict(row)


def _verifier_parent(
    session: Session,
    key: str,
    row: dict[str, Any],
    table: Table,
    parent: Any,
) -> None:
    """Verify that a GPAO child row belongs to the already synchronized parent."""
    parent_key = REFERENCE_SPECS[key]["parent"]
    if parent_key is None or parent is None:
        return

    parent_column = column_name(table, REFERENCE_SPECS[key]["parent_ids"])
    if parent_column is None:
        return

    parent_table = source_table(session, parent_key)
    parent_id_column = column_name(parent_table, REFERENCE_SPECS[parent_key]["ids"])
    if parent_id_column is None:
        raise HTTPException(
            status_code=503, detail="Colonne ID GPAO parente introuvable."
        )

    parent_row = source_record(session, parent_key, str(parent.source_gpao_id))
    if str(row.get(parent_column)) != str(parent_row[parent_id_column]):
        raise HTTPException(
            status_code=400, detail=f"La hiérarchie GPAO de {key} est incohérente."
        )


def sync_reference(
    db: Session,
    gpao: Session,
    key: str,
    source_id: str,
    parent: Any | None = None,
) -> Any:
    """Copy a GPAO reference into the local database, creating or updating it."""
    spec = REFERENCE_SPECS[key]
    table = source_table(gpao, key)
    row = source_record(gpao, key, source_id)

    id_column = column_name(table, spec["ids"])
    source_key = str(row[id_column]) if id_column else source_id

    label_column = column_name(table, spec["labels"])
    if label_column is None:
        raise HTTPException(
            status_code=503, detail=f"Colonne libellé GPAO absente pour {key}."
        )
    label = str(row.get(label_column) or source_key)[:255]

    code_column = column_name(table, spec["codes"])
    code = (
        str(row.get(code_column) or source_key)[:100]
        if code_column
        else source_key[:100]
    )

    _verifier_parent(gpao, key, row, table, parent)

    model = spec["model"]
    entity = db.scalar(select(model).where(model.source_gpao_id == source_key))
    if entity is None:
        entity = model(source_gpao_id=source_key, code=code, libelle=label)
        db.add(entity)
    else:
        entity.code = code
        entity.libelle = label

    foreign_key = CHILD_FOREIGN_KEY.get(key)
    if foreign_key is not None and parent is not None:
        setattr(entity, foreign_key, parent.id)

    db.flush()
    return entity


def resolve_plpf(
    db: Session,
    gpao: Session,
    processus_id: str,
    ligne_id: str | None,
    plan_id: str | None,
    fonction_id: str | None,
) -> tuple[str, str | None, str | None, str | None]:
    """Synchronize the process and require LPF only for Production."""
    processus = sync_reference(db, gpao, "processus", processus_id)
    if processus.libelle.strip().casefold() != "production":
        return processus.id, None, None, None
    if not ligne_id or not plan_id:
        raise HTTPException(
            status_code=422,
            detail="Pour le processus Production, la ligne et le plan sont obligatoires.",
        )
    ligne = sync_reference(db, gpao, "ligne", ligne_id, processus)
    plan = sync_reference(db, gpao, "plan", plan_id, ligne)
    fonction = sync_reference(db, gpao, "fonction", fonction_id, plan) if fonction_id else None
    return processus.id, ligne.id, plan.id, fonction.id if fonction else None

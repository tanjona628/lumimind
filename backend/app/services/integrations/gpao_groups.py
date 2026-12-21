from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

from sqlalchemy import MetaData, String, Table, bindparam, cast, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Session


class GpaoGroupsConfigurationError(RuntimeError):
    pass


@dataclass(frozen=True)
class _GroupColumns:
    table: Table
    group_id: object
    group_label: object


@dataclass(frozen=True)
class _MembershipColumns:
    table: Table
    group_id: object
    matricule: object


@dataclass(frozen=True)
class _OperatorColumns:
    table: Table
    matricule: object
    nom: object
    prenom: object
    actifs: object


def _column(table: Table, candidates: tuple[str, ...], description: str):
    columns = {column.name.lower(): column for column in table.columns}
    for candidate in candidates:
        if candidate.lower() in columns:
            return columns[candidate.lower()]
    raise GpaoGroupsConfigurationError(
        f"Colonne {description} introuvable dans la vue {table.fullname}. "
        f"Colonnes disponibles: {', '.join(columns)}"
    )


@lru_cache(maxsize=8)
def _reflected_views(bind: object) -> tuple[Table, Table]:
    metadata = MetaData()
    try:
        groups = Table("geo_groupe_gpao", metadata, schema="ged", autoload_with=bind)
        members = Table("matricule_gpao_groupe", metadata, schema="ged", autoload_with=bind)
    except SQLAlchemyError as error:
        raise GpaoGroupsConfigurationError(
            "Les vues ged.geo_groupe_gpao et ged.matricule_gpao_groupe sont introuvables."
        ) from error
    return groups, members


def _views(session: Session) -> tuple[Table, Table]:
    return _reflected_views(session.bind)


def _group_columns(session: Session) -> _GroupColumns:
    groups, members = _views(session)
    group_id = _column(
        groups,
        ("id_groupe", "groupe_id", "id", "code", "code_groupe"),
        "l'identifiant du groupe",
    )
    group_label = _column(
        groups,
        ("groupe", "libelle", "label", "nom", "libelle_groupe", "nom_groupe", "designation"),
        "le libellé du groupe",
    )
    return _GroupColumns(groups, group_id, group_label)


def _membership_columns(session: Session) -> _MembershipColumns:
    _, members = _views(session)
    member_group_id = _column(
        members,
        ("id_groupe", "groupe_id", "code_groupe", "geo_groupe_id"),
        "l'identifiant du groupe dans la vue des matricules",
    )
    matricule = _column(
        members,
        ("matricule", "matricule_gpao", "matricule_utilisateur", "id_matricule", "employee_id"),
        "le matricule",
    )
    return _MembershipColumns(members, member_group_id, matricule)


@lru_cache(maxsize=8)
def _reflected_operator(bind: object) -> Table:
    metadata = MetaData()
    try:
        return Table("operateur", metadata, schema="public", autoload_with=bind)
    except SQLAlchemyError as error:
        raise GpaoGroupsConfigurationError(
            "La table public.operateur est introuvable dans la base GPAO."
        ) from error


def _operator_columns(session: Session) -> _OperatorColumns:
    operator = _reflected_operator(session.bind)
    return _OperatorColumns(
        operator,
        _column(operator, ("matricule", "matricule_gpao", "id_matricule"), "le matricule opérateur"),
        _column(operator, ("nom", "nom_famille", "lastname"), "le nom opérateur"),
        _column(operator, ("prenoms", "prenom", "prénom", "first_name", "firstname"), "le prénom opérateur"),
        _column(operator, ("actifs", "actif", "active"), "le statut actif opérateur"),
    )


def _operator_statement(columns: _OperatorColumns, search: str = ""):
    full_name = func.concat_ws(" ", columns.prenom, columns.nom)
    matricule_text = cast(columns.matricule, String)
    statement = select(
        columns.matricule.label("id"),
        columns.matricule.label("matricule"),
        full_name.label("nom"),
    ).where(
        cast(columns.actifs, String) == "1",
        matricule_text.op("~")(r"^[0-9]+$"),
    )
    if search:
        pattern = f"%{search}%"
        statement = statement.where(
            or_(matricule_text.ilike(pattern), full_name.ilike(pattern))
        )
    return statement.order_by(columns.nom, columns.prenom, columns.matricule)


def list_assignable_users(
    session: Session, search: str, skip: int, limit: int
) -> list[dict[str, str | None]]:
    columns = _operator_columns(session)
    statement = _operator_statement(columns, search).offset(skip).limit(limit)
    return [dict(row) for row in session.execute(statement).mappings()]


def list_all_assignable_users(session: Session) -> list[dict[str, str | None]]:
    columns = _operator_columns(session)
    return [dict(row) for row in session.execute(_operator_statement(columns)).mappings()]


def find_assignable_users_by_matricules(
    session: Session,
    matricules: list[str],
) -> list[dict[str, str]]:
    """Find all requested active GPAO users with one set-based database query."""
    normalized = list(dict.fromkeys(value.strip().lower() for value in matricules if value.strip()))
    if not normalized:
        return []

    columns = _operator_columns(session)
    matricule_text = cast(columns.matricule, String)
    normalized_column = func.lower(func.trim(matricule_text))
    full_name = func.concat_ws(" ", columns.prenom, columns.nom)
    selected_columns = (
        matricule_text.label("id"),
        matricule_text.label("matricule"),
        full_name.label("nom"),
    )
    active_and_supported = (
        cast(columns.actifs, String) == "1",
        matricule_text.op("~")(r"^[0-9]+$"),
    )

    if len(normalized) > 10_000:
        requested = func.unnest(
            bindparam("normalized_matricules", type_=ARRAY(String()))
        ).table_valued("normalized_matricule").alias("requested")
        statement = (
            select(*selected_columns)
            .select_from(
                columns.table.join(
                    requested,
                    normalized_column == requested.c.normalized_matricule,
                )
            )
            .where(*active_and_supported)
        )
        rows = session.execute(
            statement,
            {"normalized_matricules": normalized},
        ).mappings()
    else:
        statement = (
            select(*selected_columns)
            .where(
                *active_and_supported,
                normalized_column.in_(normalized),
            )
        )
        rows = session.execute(statement).mappings()

    return [
        {
            "id": str(row["id"]),
            "matricule": str(row["matricule"]),
            "nom": str(row["nom"] or ""),
        }
        for row in rows
    ]


def is_active_gpao_operator(session: Session, matricule: str) -> bool:
    value = matricule.strip()
    if not value:
        return False

    columns = _operator_columns(session)
    statement = (
        select(columns.matricule)
        .where(
            cast(columns.matricule, String) == value,
            cast(columns.actifs, String) == "1",
        )
        .limit(1)
    )
    return session.scalar(statement) is not None


def list_groups(session: Session, search: str, skip: int, limit: int) -> list[dict[str, str]]:
    columns = _group_columns(session)
    statement = select(columns.group_id.label("id"), columns.group_label.label("label"))
    if search:
        pattern = f"%{search}%"
        statement = statement.where(
            or_(cast(columns.group_id, String).ilike(pattern), columns.group_label.ilike(pattern))
        )
    statement = statement.order_by(columns.group_label, columns.group_id).offset(skip).limit(limit)
    return [dict(row) for row in session.execute(statement).mappings()]


def list_group_users(
    reference_session: Session,
    gpao_session: Session,
    group_id: str,
    search: str,
    skip: int,
    limit: int,
) -> list[dict[str, str | None]]:
    membership = _membership_columns(reference_session)
    group_ids = {group_id, group_id.lstrip("0") or "0"}
    membership_statement = select(membership.matricule).where(
        cast(membership.group_id, String).in_(group_ids)
    ).distinct()
    matricules = [row[0] for row in reference_session.execute(membership_statement)]
    if not matricules:
        return []

    operator = _operator_columns(gpao_session)
    full_name = func.concat_ws(" ", operator.prenom, operator.nom)
    matricule_values = {str(value).strip().lstrip("0") or "0" for value in matricules}
    statement = select(
        operator.matricule.label("id"),
        operator.matricule.label("matricule"),
        full_name.label("nom"),
    ).where(
        or_(
            cast(operator.matricule, String).in_(matricule_values),
            func.ltrim(cast(operator.matricule, String), "0").in_(matricule_values),
        ),
        cast(operator.actifs, String) == "1",
        cast(operator.matricule, String).op("~")(r"^[0-9]+$"),
    )
    if search:
        statement = statement.where(
            or_(cast(operator.matricule, String).ilike(f"%{search}%"), full_name.ilike(f"%{search}%"))
        )
    statement = statement.order_by(operator.nom, operator.prenom, operator.matricule).offset(skip).limit(limit)
    return [dict(row) for row in gpao_session.execute(statement).mappings()]
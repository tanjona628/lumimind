from __future__ import annotations

from sqlalchemy import and_, false, or_, select
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.orm import Session

from app.models.entities import Course, LigneProduction, Processus, UserRoleAssignment


def assigned_roles(db: Session, matricule: str | None) -> list[str]:
    if not matricule:
        return []
    return list(
        db.scalars(
            select(UserRoleAssignment.role_code)
            .where(UserRoleAssignment.matricule == matricule)
            .distinct()
        ).all()
    )


def manager_scopes(db: Session, matricule: str | None) -> list[UserRoleAssignment]:
    if not matricule:
        return []
    return list(
        db.scalars(
            select(UserRoleAssignment).where(
                UserRoleAssignment.matricule == matricule,
                UserRoleAssignment.role_code == "manager",
            )
        ).all()
    )


def reclamation_responsable_scopes(
    db: Session, matricule: str | None
) -> list[UserRoleAssignment]:
    if not matricule:
        return []
    return list(
        db.scalars(
            select(UserRoleAssignment).where(
                UserRoleAssignment.matricule == matricule,
                UserRoleAssignment.role_code == "reclamation_responsable",
            )
        ).all()
    )


def manager_scope_requires_line(process: Processus) -> bool:
    return process.libelle.strip().casefold() in {"production", "administration"}


def manager_course_filter(
    db: Session, matricule: str | None
) -> ColumnElement[bool]:
    predicates = []
    for scope in manager_scopes(db, matricule):
        process = db.get(Processus, scope.processus_id)
        if process is None:
            continue
        if manager_scope_requires_line(process) and scope.ligne_id is None:
            continue
        predicates.append(
            and_(
                Course.processus_id == scope.processus_id,
                *(
                    [Course.ligne_id == scope.ligne_id]
                    if scope.ligne_id is not None
                    else []
                ),
            )
        )
    if not predicates:
        return false()

    return or_(*predicates)


def manager_can_manage_course(
    db: Session, matricule: str | None, course: Course
) -> bool:
    return manager_can_manage_plpf(
        db,
        matricule,
        course.processus_id,
        course.ligne_id,
    )


def manager_can_manage_survey(
    db: Session, matricule: str | None, settings: dict[str, object]
) -> bool:
    if not isinstance(settings, dict):
        return False
    manager_creation = settings.get("managerCreation")
    if not isinstance(manager_creation, dict):
        return False
    classification = manager_creation.get("classification")
    if not isinstance(classification, dict):
        return False

    raw_processus_id = classification.get("processusId")
    if not isinstance(raw_processus_id, str) or not raw_processus_id.strip():
        return False
    processus_id = raw_processus_id.strip()
    processus = db.scalar(
        select(Processus).where(Processus.source_gpao_id == processus_id)
    )
    if processus is None:
        processus = db.get(Processus, processus_id)
    if processus is None:
        return False

    raw_ligne_id = classification.get("ligneId")
    ligne_id: str | None = None
    if raw_ligne_id is not None and raw_ligne_id != "":
        if not isinstance(raw_ligne_id, str):
            return False
        line_reference = raw_ligne_id.strip()
        if not line_reference:
            return False
        ligne = db.scalar(
            select(LigneProduction).where(
                LigneProduction.processus_id == processus.id,
                or_(
                    LigneProduction.source_gpao_id == line_reference,
                    LigneProduction.id == line_reference,
                ),
            )
        )
        if ligne is None:
            return False
        ligne_id = ligne.id

    return manager_can_manage_plpf(db, matricule, processus.id, ligne_id)


def manager_can_manage_plpf(
    db: Session,
    matricule: str | None,
    processus_id: str | None,
    ligne_id: str | None,
) -> bool:
    for scope in manager_scopes(db, matricule):
        if processus_id != scope.processus_id:
            continue
        process = db.get(Processus, scope.processus_id)
        if process is None:
            continue
        if manager_scope_requires_line(process) and scope.ligne_id is None:
            continue
        if scope.ligne_id is None or ligne_id == scope.ligne_id:
            return True
    return False

"""Routes CRUD des cours."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse, Response
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import RoleChecker, get_roles
from app.models.entities import (
    Course,
    CourseAccess,
    CourseAssignment,
    CourseConsultation,
    CourseLocalDocument,
    CourseModule,
    CourseValidation,
    CourseVersion,
    Fonction,
    LigneProduction,
    Plan,
    Processus,
    Notification,
    Role,
    User,
    UserRoleAssignment,
    UserRole,
)
from app.routers.courses.dependencies import allow_manager, allow_user, current_user
from app.schemas.entities import (
    CourseAccessCreate,
    CourseAccessBatchCreate,
    CourseCreate,
    CourseDecision,
    CourseResubmissionCreate,
    CourseSubmissionCreate,
)
from app.schemas.cours import (
    CourseCorrectionRequest,
    CourseDocumentRead,
    CourseCreateRequest,
    CourseModuleCreate,
    ModuleContentPreviewRead,
    CourseListItem,
    CourseRead,
    CourseScheduleUpdate,
    CourseUpdate,
    CourseVersionRead,
)
from app.services.courses.course_service import CourseService
from app.services.courses.course_publication_service import (
    course_has_scheduled_modules_not_open,
    learner_has_course_access,
    module_is_open,
    publish_course_now,
    update_course_schedule,
)
from app.services.courses.course_pdf_storage import course_pdf_path, save_course_pdf
from app.services.courses.course_pdf_storage import course_pdf_exists
from app.services.courses.course_module_page_storage import course_module_page_path, save_course_module_page
from app.services.courses.course_module_content import build_module_content_preview
from app.services.courses.course_docx import (
    course_docx_exists,
    course_docx_path,
    create_docx_preview,
    extract_course_docx_module_content,
    save_course_docx,
)
from app.services.courses.course_office_storage import (
    course_office_exists,
    course_office_path,
    save_course_office_document,
)
from app.services.courses.course_document_storage import (
    get_course_document as get_course_document_content,
    delete_course_document_file,
    save_course_document,
)
from app.services.courses.ged_document_pdf import (
    LibreOfficeConversionError,
    LibreOfficeUnavailableError,
    convertir_document_office_en_pdf,
)
from app.services.integrations.ged_document import GedDocumentError, telecharger_document_ged
from app.services.storage.object_storage import delete_prefix
from app.services.integrations.gpao_groups import (
    GpaoGroupsConfigurationError,
    list_all_assignable_users,
    list_assignable_users,
    list_group_users,
    list_groups,
)
from app.services.identity.user_access_service import (
    manager_can_manage_course,
    manager_can_manage_plpf,
    manager_course_filter,
)
from app.services.courses.course_approval_service import (
    create_and_submit_course,
    course_history,
    decide_course,
    pending_courses,
    publish_course as publish_approved_course,
    submit_course,
    validator_by_matricule,
)

router = APIRouter(dependencies=[Depends(allow_user)])
validation_router = APIRouter()


def _is_manager_role(roles: list[str]) -> bool:
    return any(role in {"manager", "admin", "superadmin"} for role in roles)


def _can_manage_course(
    course: Course, user: User, roles: list[str], db: Session
) -> bool:
    return (
        "superadmin" in roles
        or "admin" in roles
        or (
            "manager" in roles
            and manager_can_manage_course(db, user.matricule, course)
        )
    )


def verifier_course_editor(
    course_id: str,
    db: Session,
    user: User,
    roles: list[str],
) -> None:
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    if not _can_manage_course(course, user, roles, db):
        raise HTTPException(status_code=403, detail="Vous n’êtes pas autorisé à modifier ce cours.")


def require_course_editor(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> None:
    verifier_course_editor(course_id, db, user, roles)


def _verifier_acces_apprenant(
    course: Course,
    user: User,
    roles: list[str],
    db: Session,
    *,
    source_complet_requis: bool = False,
) -> None:
    if _can_manage_course(course, user, roles, db):
        return
    if not learner_has_course_access(course, user):
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if source_complet_requis and course_has_scheduled_modules_not_open(course):
        raise HTTPException(
            status_code=404,
            detail="Le document complet reste indisponible tant que tous les modules ne sont pas ouverts.",
        )


def _course_read(course: Course, roles: list[str] | None = None) -> CourseRead:
    course_read = CourseRead.model_validate(course)
    course_read.documents = [
        CourseDocumentRead.model_validate(document).model_copy(
            update={"url": f"/api/courses/{course.id}/documents/{document.id}"}
        )
        for document in course.documents
    ]
    if course_docx_exists(course.id):
        course_read.docx_url = f"/api/courses/{course.id}/docx"
    if course_office_exists(course.id, "pptx"):
        course_read.pptx_url = f"/api/courses/{course.id}/pptx"
    if course_office_exists(course.id, "xlsx"):
        course_read.xlsx_url = f"/api/courses/{course.id}/xlsx"
    if roles is not None and not _is_manager_role(roles):
        course_read.modules = [
            module for module in course_read.modules
            if module.date_ouverture is None or module.date_ouverture <= datetime.now(timezone.utc)
        ]
        modules_ouverts = {module.id for module in course_read.modules}
        course_read.lecons = [
            lesson for lesson in course_read.lecons
            if lesson.module_id is None or lesson.module_id in modules_ouverts
        ]
        course_read.source_modules = []
        if course_has_scheduled_modules_not_open(course):
            course_read.pdf_url = None
            course_read.docx_url = None
            course_read.pptx_url = None
            course_read.xlsx_url = None
            course_read.documents = []
    return course_read


def _matricule_key(value: object) -> str:
    normalized = str(value or "").strip().casefold()
    if normalized.isdigit():
        return normalized.lstrip("0") or "0"
    return normalized


def _user_has_admin_access(user: User, db: Session) -> bool:
    if any(role.role.code in {"admin", "superadmin"} for role in user.roles):
        return True
    if not user.matricule:
        return False
    return (
        db.scalar(
            select(UserRoleAssignment.id).where(
                UserRoleAssignment.matricule == user.matricule,
                UserRoleAssignment.role_code == "admin",
            )
        )
        is not None
    )


def _resolve_assignations(user_ids: list[str], gpao: Session) -> list[dict[str, str | None]]:
    unique_ids = list(dict.fromkeys(user_id.strip() for user_id in user_ids if user_id.strip()))
    available = {
        _matricule_key(user["matricule"]): user
        for user in list_all_assignable_users(gpao)
        if user.get("matricule")
    }
    assignees = [available[_matricule_key(user_id)] for user_id in unique_ids if _matricule_key(user_id) in available]
    if len(assignees) != len(unique_ids):
        raise HTTPException(status_code=422, detail="Un utilisateur assigné est introuvable dans la base GPAO.")
    return assignees


def _resolve_group_assignations(
    group_ids: list[str], reference: Session, gpao: Session
) -> list[dict[str, str | None]]:
    users_by_id: dict[str, dict[str, str | None]] = {}
    for group_id in dict.fromkeys(group_ids):
        skip = 0
        while True:
            users = list_group_users(reference, gpao, group_id, "", skip, 100)
            users_by_id.update((user["id"], user) for user in users)
            if len(users) < 100:
                break
            skip += len(users)
    return list(users_by_id.values())


def _mettre_a_jour_assignations_planification(
    course: Course,
    schedule: CourseScheduleUpdate,
    gpao: Session | None,
    reference: Session | None,
) -> None:
    champs_audience = {
        "assignation_ids",
        "assignation_groupe_ids",
        "assigner_tous_utilisateurs",
        "assignation_exclue_ids",
    }
    if not champs_audience.intersection(schedule.model_fields_set):
        return
    if gpao is None:
        raise HTTPException(status_code=503, detail="La base GPAO n'est pas configurée.")

    user_ids = schedule.assignation_ids or []
    group_ids = schedule.assignation_groupe_ids or []
    excluded_ids = set(schedule.assignation_exclue_ids or [])
    assignees_by_id: dict[str, dict[str, str | None]] = {}
    try:
        if schedule.assigner_tous_utilisateurs:
            assignees_by_id = {
                user["id"]: user
                for user in list_all_assignable_users(gpao)
            }
        else:
            assignees_by_id.update(
                (user["id"], user) for user in _resolve_assignations(user_ids, gpao)
            )
            if group_ids:
                if reference is None:
                    raise HTTPException(
                        status_code=503,
                        detail="La base de référence est nécessaire pour assigner des groupes.",
                    )
                assignees_by_id.update(
                    (user["id"], user)
                    for user in _resolve_group_assignations(group_ids, reference, gpao)
                )
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    assignees = [
        user for user_id, user in assignees_by_id.items() if user_id not in excluded_ids
    ]
    if not assignees:
        raise HTTPException(
            status_code=422,
            detail="Sélectionnez au moins un utilisateur ou un groupe pour ce cours.",
        )

    if course.statut not in {"PUBLIE", "ARCHIVE"}:
        course.statut = "VALIDE_N1"
    course.assignation_utilisateur_ids = list(user_ids)
    course.assignation_groupe_ids = list(group_ids)
    course.assigner_tous_utilisateurs = bool(schedule.assigner_tous_utilisateurs)
    course.assignation_exclue_ids = list(excluded_ids)
    course.assignations = [
        CourseAssignment(
            utilisateur_id=user["id"],
            matricule=user.get("matricule"),
            nom=user.get("nom") or user.get("id") or "",
        )
        for user in assignees
    ]
    course.autorisations.clear()
    primary = assignees[0]
    course.assignation_id = primary["id"]
    course.assignation_matricule = primary.get("matricule")
    course.assignation_nom = primary.get("nom")


@router.get("/utilisateurs-assignables", dependencies=[Depends(allow_manager)])
async def get_assignable_course_users(
    search: str = Query("", max_length=100),
    first: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    gpao: Session = Depends(obtenir_session_gpao_optionnelle),
):
    search = search.strip()
    if search and len(search) < 2:
        raise HTTPException(status_code=422, detail="La recherche doit contenir au moins 2 caractères.")
    if gpao is None:
        raise HTTPException(status_code=503, detail="La base GPAO n'est pas configuree.")
    try:
        page_limit = limit if not search else min(limit, 10)
        return list_assignable_users(gpao, search, first, page_limit)
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("/ged/document", dependencies=[Depends(allow_manager)])
async def get_ged_document(
    url: str = Query(..., min_length=1, max_length=2048),
):
    try:
        contenu, content_type = await telecharger_document_ged(url)
    except GedDocumentError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from error
    return Response(
        content=contenu,
        media_type=content_type,
        headers={"Cache-Control": "no-store"},
    )


@router.get("/ged/document/pdf", dependencies=[Depends(allow_manager)])
async def get_ged_document_pdf(
    url: str = Query(..., min_length=1, max_length=2048),
):
    try:
        contenu, content_type = await telecharger_document_ged(url)
        if content_type == "application/pdf":
            return Response(
                content=contenu,
                media_type="application/pdf",
                headers={"Cache-Control": "no-store"},
            )

        extension_par_type = {
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
        }
        extension = extension_par_type.get(content_type)
        if not extension:
            raise HTTPException(
                status_code=415,
                detail="Seuls les fichiers PDF, DOCX, PPTX et XLSX peuvent être affichés.",
            )
        pdf_path = await convertir_document_office_en_pdf(contenu, extension)
    except GedDocumentError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from error
    except LibreOfficeUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except LibreOfficeConversionError as error:
        status_code = 504 if "dépassé le délai" in str(error) else 422
        raise HTTPException(status_code=status_code, detail=str(error)) from error

    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename="document.pdf",
        content_disposition_type="inline",
        headers={"Cache-Control": "no-store"},
    )


@router.get("/groupes-assignables", dependencies=[Depends(allow_manager)])
def get_assignable_groups(
    search: str = Query("", max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    reference: Session = Depends(obtenir_session_reference_optionnelle),
):
    if reference is None:
        raise HTTPException(status_code=503, detail="La base reference n'est pas configuree.")
    try:
        return list_groups(reference, search.strip(), skip, limit)
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("/groupes-assignables/{group_id}/utilisateurs", dependencies=[Depends(allow_manager)])
async def get_assignable_group_users(
    group_id: str,
    search: str = Query("", max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    reference: Session = Depends(obtenir_session_reference_optionnelle),
    gpao: Session = Depends(obtenir_session_gpao_optionnelle),
):
    if reference is None or gpao is None:
        raise HTTPException(status_code=503, detail="Les bases reference et GPAO doivent etre configurees.")
    try:
        return list_group_users(reference, gpao, group_id, search.strip(), skip, limit)
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


def _avec_libelles_plpf(
    db: Session,
    courses: list[Any],
    roles: list[str] | None = None,
) -> list[CourseListItem]:
    """Joint les 4 niveaux PLPF locaux pour exposer leurs libellés."""
    processus_ids = {course.processus_id for course in courses}
    ligne_ids = {course.ligne_id for course in courses if course.ligne_id}
    plan_ids = {course.plan_id for course in courses if course.plan_id}
    fonction_ids = {course.fonction_id for course in courses if course.fonction_id}

    libelles_processus = {
        item.id: item.libelle
        for item in db.execute(
            select(Processus).where(Processus.id.in_(processus_ids))
        ).scalars()
    }
    libelles_lignes = {
        item.id: item.libelle
        for item in db.execute(
            select(LigneProduction).where(LigneProduction.id.in_(ligne_ids))
        ).scalars()
    }
    libelles_plans = {
        item.id: item.libelle
        for item in db.execute(select(Plan).where(Plan.id.in_(plan_ids))).scalars()
    }
    libelles_fonctions = {
        item.id: item.libelle
        for item in db.execute(
            select(Fonction).where(Fonction.id.in_(fonction_ids))
        ).scalars()
    }
    sources_processus = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Processus).where(Processus.id.in_(processus_ids))).scalars()
    }
    sources_lignes = {
        item.id: item.source_gpao_id
        for item in db.execute(select(LigneProduction).where(LigneProduction.id.in_(ligne_ids))).scalars()
    }
    sources_plans = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Plan).where(Plan.id.in_(plan_ids))).scalars()
    }
    sources_fonctions = {
        item.id: item.source_gpao_id
        for item in db.execute(select(Fonction).where(Fonction.id.in_(fonction_ids))).scalars()
    }

    items: list[CourseListItem] = []
    for course in courses:
        item = CourseListItem.model_validate(course)
        if course_docx_exists(course.id):
            item.docx_url = f"/api/courses/{course.id}/docx"
        if course_office_exists(course.id, "pptx"):
            item.pptx_url = f"/api/courses/{course.id}/pptx"
        if course_office_exists(course.id, "xlsx"):
            item.xlsx_url = f"/api/courses/{course.id}/xlsx"
        item.processus_label = libelles_processus.get(course.processus_id, '')
        item.ligne_label = libelles_lignes.get(course.ligne_id or '', '')
        item.plan_label = libelles_plans.get(course.plan_id or '', '')
        item.fonction_label = libelles_fonctions.get(course.fonction_id or '', '')
        item.processus_source_id = sources_processus.get(course.processus_id, '')
        item.ligne_source_id = sources_lignes.get(course.ligne_id or '', '')
        item.plan_source_id = sources_plans.get(course.plan_id or '', '')
        item.fonction_source_id = sources_fonctions.get(course.fonction_id or '', '')
        if roles is not None and not _is_manager_role(roles):
            item.modules = [
                module for module in item.modules
                if module.date_ouverture is None or module.date_ouverture <= datetime.now(timezone.utc)
            ]
            modules_ouverts = {module.id for module in item.modules}
            item.lecons = [
                lesson for lesson in item.lecons
                if lesson.module_id is None or lesson.module_id in modules_ouverts
            ]
            item.source_modules = []
            if course_has_scheduled_modules_not_open(course):
                item.pdf_url = None
                item.docx_url = None
                item.pptx_url = None
                item.xlsx_url = None
        items.append(item)
    return items


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
async def create_course(
    course_data: CourseCreateRequest,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    if "manager" in roles and not {"admin", "superadmin"}.intersection(roles):
        try:
            _, processus_id, ligne_id, _, _ = (
                CourseService._validate_course_references(db, course_data, gpao)
            )
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        if not manager_can_manage_plpf(
            db, user.matricule, processus_id, ligne_id
        ):
            db.rollback()
            raise HTTPException(
                status_code=403,
                detail="Le PLPF du cours ne fait pas partie de votre périmètre.",
            )

    if course_data.administrateur_delegue_id:
        admin = db.get(User, course_data.administrateur_delegue_id)
        if admin is None or not admin.actif or not _user_has_admin_access(admin, db):
            raise HTTPException(status_code=422, detail="L’administrateur délégué sélectionné est invalide.")
    if course_data.assignation_groupe_ids:
        if gpao is None or reference is None:
            raise HTTPException(status_code=503, detail="Les bases reference et GPAO doivent etre configurees.")
        try:
            exclusions = set(course_data.assignation_exclue_ids)
            assignees_by_id = {
                user["id"]: user
                for user in _resolve_group_assignations(
                    course_data.assignation_groupe_ids, reference, gpao
                )
            }
            requested_ids = course_data.assignation_ids or (
                [course_data.assignation_id] if course_data.assignation_id else []
            )
            if requested_ids:
                assignees_by_id.update(
                    (user["id"], user) for user in _resolve_assignations(requested_ids, gpao)
                )
            assignees = [
                user for user_id, user in assignees_by_id.items() if user_id not in exclusions
            ]
        except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
    elif course_data.assigner_tous_utilisateurs:
        if gpao is None:
            raise HTTPException(status_code=503, detail="La base GPAO n'est pas configuree.")
        exclusions = set(course_data.assignation_exclue_ids)
        assignees = [
            user
            for user in list_all_assignable_users(gpao)
            if user["id"] not in exclusions
        ]
    else:
        requested_ids = course_data.assignation_ids or (
            [course_data.assignation_id] if course_data.assignation_id else []
        )
        if requested_ids and gpao is None:
            raise HTTPException(status_code=503, detail="La base GPAO n'est pas configuree.")
        assignees = _resolve_assignations(requested_ids, gpao) if gpao is not None else []
    course_data.cree_par = user.id
    try:
        course = CourseService.create_course(db, course_data, gpao, assignees=assignees)
        course.assignation_utilisateur_ids = list(course_data.assignation_ids or (
            [course_data.assignation_id] if course_data.assignation_id else []
        ))
        course.assignation_groupe_ids = list(course_data.assignation_groupe_ids)
        course.assigner_tous_utilisateurs = course_data.assigner_tous_utilisateurs
        course.assignation_exclue_ids = list(course_data.assignation_exclue_ids)
        db.commit()
        db.refresh(course)
        return CourseRead.model_validate(course)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/my-courses", dependencies=[Depends(allow_manager)])
def get_my_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    if "superadmin" in roles or "admin" in roles:
        statement = (
            select(Course)
            .order_by(Course.cree_le.desc())
            .offset(skip)
            .limit(limit)
        )
    else:
        statement = (
            select(Course)
            .where(manager_course_filter(db, user.matricule))
            .order_by(Course.cree_le.desc())
            .offset(skip)
            .limit(limit)
        )
    courses = db.scalars(statement).all()
    return _avec_libelles_plpf(db, courses)


@router.get("/assigned-courses")
def get_assigned_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    if not user.matricule:
        courses = CourseService.get_assigned_courses_by_matricule(
            db, matricule="", skip=skip, limit=limit, user_id=user.id
        )
        return _avec_libelles_plpf(db, courses, roles)
    courses = CourseService.get_assigned_courses_by_matricule(
        db, matricule=user.matricule, skip=skip, limit=limit, user_id=user.id
    )
    return _avec_libelles_plpf(db, courses, roles)


@router.get("")
def get_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    if "superadmin" in roles or "admin" in roles:
        courses = CourseService.get_courses(db, skip=skip, limit=limit)
    elif "manager" in roles:
        courses = db.scalars(
            select(Course)
            .where(manager_course_filter(db, user.matricule))
            .order_by(Course.cree_le.desc())
            .offset(skip)
            .limit(limit)
        ).all()
    else:
        courses = CourseService.get_assigned_courses_by_matricule(
            db,
            matricule=user.matricule or "",
            skip=skip,
            limit=limit,
            user_id=user.id,
        )
    return _avec_libelles_plpf(db, courses, roles)


@router.post("/soumettre", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_and_submit_course_for_validation(
    submission: CourseSubmissionCreate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    if "manager" in roles and not {"admin", "superadmin"}.intersection(roles):
        try:
            _, processus_id, ligne_id, _, _ = (
                CourseService._validate_course_references(db, submission, gpao)
            )
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if not manager_can_manage_plpf(
            db, user.matricule, processus_id, ligne_id
        ):
            db.rollback()
            raise HTTPException(
                status_code=403,
                detail="Le PLPF du cours ne fait pas partie de votre périmètre.",
            )
    try:
        course = create_and_submit_course(db, submission, user)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return CourseRead.model_validate(course)


@router.get("/validateurs/{matricule}", dependencies=[Depends(allow_manager)])
def get_course_validator(
    matricule: str,
    db: Session = Depends(obtenir_session),
    manager: User = Depends(current_user),
):
    try:
        validator = validator_by_matricule(db, matricule, manager)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {
        "id": validator.id,
        "nom": validator.nom,
        "prenom": validator.prenom,
        "matricule": validator.matricule,
    }


@validation_router.get(
    "/validations/en-attente",
    dependencies=[Depends(RoleChecker(["chef", "chef_hierarchique", "validateur"]))],
)
def get_pending_course_validations(
    db: Session = Depends(obtenir_session),
    validator: User = Depends(current_user),
):
    return pending_courses(db, validator)


@router.get("/employes", dependencies=[Depends(allow_manager)])
def search_course_access_employees(
    recherche: str = Query("", max_length=100),
    db: Session = Depends(obtenir_session),
):
    search = recherche.strip()
    if search and len(search) < 2:
        raise HTTPException(status_code=422, detail="La recherche doit contenir au moins 2 caractères.")
    statement = select(User).where(User.actif.is_(True), User.matricule.is_not(None))
    if search:
        pattern = f"%{search}%"
        statement = statement.where(
            User.nom.ilike(pattern)
            | User.prenom.ilike(pattern)
            | User.matricule.ilike(pattern)
        )
    employees = db.scalars(statement.order_by(User.nom, User.prenom).limit(100)).all()
    return [
        {
            "id": employee.id,
            "matricule": employee.matricule,
            "nom": employee.nom,
            "prenom": employee.prenom,
        }
        for employee in employees
    ]


@router.get("/administrateurs-assignables", dependencies=[Depends(allow_manager)])
def list_assignable_course_administrators(db: Session = Depends(obtenir_session)):
    admin_user_ids = (
        select(UserRole.user_id)
        .join(Role, Role.id == UserRole.role_id)
        .where(Role.code.in_(("admin", "superadmin")))
    )
    assigned_admin_user_ids = select(User.id).join(
        UserRoleAssignment, UserRoleAssignment.matricule == User.matricule
    ).where(UserRoleAssignment.role_code == "admin")
    administrators = db.scalars(
        select(User)
        .where(
            User.actif.is_(True),
            or_(User.id.in_(admin_user_ids), User.id.in_(assigned_admin_user_ids)),
        )
        .distinct()
        .order_by(User.nom, User.prenom)
    ).all()
    return [
        {
            "id": administrator.id,
            "nom": administrator.nom,
            "prenom": administrator.prenom,
            "email": administrator.email,
        }
        for administrator in administrators
    ]


@router.get("/{course_id}")
def get_course(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    _verifier_acces_apprenant(course, user, roles, db)
    course_read = _course_read(course, roles)
    processus = db.get(Processus, course.processus_id)
    course_read.processus_label = processus.libelle if processus else ''
    return course_read


@router.post("/{course_id}/consultations", status_code=status.HTTP_204_NO_CONTENT)
def record_course_consultation(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> Response:
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db)

    if course.statut != "PUBLIE" or _is_manager_role(roles):
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    consultation = db.scalar(
        select(CourseConsultation).where(
            CourseConsultation.cours_id == course_id,
            CourseConsultation.utilisateur_id == user.id,
        )
    )
    if consultation is None:
        db.add(CourseConsultation(cours_id=course_id, utilisateur_id=user.id))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/notifications/miennes", dependencies=[Depends(allow_user)])
def get_my_course_notifications(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    notifications = db.scalars(
        select(Notification)
        .where(
            Notification.utilisateur_id == user.id,
            Notification.type == "VALIDATION_COURS",
        )
        .order_by(Notification.date_envoi.desc())
    ).all()
    return [
        {
            "id": notification.id,
            "message": notification.message,
            "lu": notification.lu,
            "date_envoi": notification.date_envoi,
        }
        for notification in notifications
    ]


@router.get(
    "/{course_id}/autorisations",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_access_grants(
    course_id: str,
    db: Session = Depends(obtenir_session),
):
    if db.get(Course, course_id) is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    grants = db.scalars(
        select(CourseAccess).where(CourseAccess.cours_id == course_id)
    ).all()
    return [
        {
            "id": grant.id,
            "matricule": grant.user.matricule,
            "nom": grant.user.nom,
            "prenom": grant.user.prenom,
        }
        for grant in grants
    ]


@router.post(
    "/{course_id}/autorisations",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def add_course_access_grant(
    course_id: str,
    access: CourseAccessCreate,
    db: Session = Depends(obtenir_session),
):
    if db.get(Course, course_id) is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    users = db.scalars(
        select(User).where(User.matricule == access.matricule.strip()).limit(2)
    ).all()
    if not users:
        raise HTTPException(status_code=422, detail="Aucun utilisateur ne correspond à ce matricule.")
    if len(users) > 1:
        raise HTTPException(status_code=409, detail="Ce matricule correspond à plusieurs utilisateurs.")
    user = users[0]
    if not user.actif:
        raise HTTPException(status_code=422, detail="Le compte utilisateur est inactif.")
    if db.scalar(
        select(CourseAccess.id).where(
            CourseAccess.cours_id == course_id,
            CourseAccess.utilisateur_id == user.id,
        )
    ):
        raise HTTPException(status_code=409, detail="Cet utilisateur est déjà autorisé.")

    grant = CourseAccess(cours_id=course_id, utilisateur_id=user.id)
    db.add(grant)
    db.commit()
    db.refresh(grant)
    return {
        "id": grant.id,
        "matricule": user.matricule,
        "nom": user.nom,
        "prenom": user.prenom,
    }


@router.post(
    "/{course_id}/autorisations/batch",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def add_course_access_grants(
    course_id: str,
    access: CourseAccessBatchCreate,
    db: Session = Depends(obtenir_session),
):
    if db.get(Course, course_id) is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    users: list[User] = []
    for matricule in access.matricules:
        matches = db.scalars(
            select(User).where(User.matricule == matricule).limit(2)
        ).all()
        if not matches:
            raise HTTPException(
                status_code=422,
                detail=f"Aucun utilisateur ne correspond au matricule {matricule}.",
            )
        if len(matches) > 1:
            raise HTTPException(
                status_code=409,
                detail=f"Le matricule {matricule} correspond à plusieurs utilisateurs.",
            )
        if not matches[0].actif:
            raise HTTPException(
                status_code=422,
                detail=f"Le compte associé au matricule {matricule} est inactif.",
            )
        if db.scalar(
            select(CourseAccess.id).where(
                CourseAccess.cours_id == course_id,
                CourseAccess.utilisateur_id == matches[0].id,
            )
        ):
            raise HTTPException(
                status_code=409,
                detail=f"L'utilisateur {matricule} est déjà autorisé.",
            )
        users.append(matches[0])

    grants = [
        CourseAccess(cours_id=course_id, utilisateur_id=user.id)
        for user in users
    ]
    db.add_all(grants)
    db.commit()
    for grant in grants:
        db.refresh(grant)
    return {
        "ajoutes": [
            {
                "id": grant.id,
                "matricule": user.matricule,
                "nom": user.nom,
                "prenom": user.prenom,
            }
            for grant, user in zip(grants, users, strict=True)
        ]
    }


@router.delete(
    "/{course_id}/autorisations/{grant_id}",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def delete_course_access_grant(
    course_id: str,
    grant_id: str,
    db: Session = Depends(obtenir_session),
):
    grant = db.get(CourseAccess, grant_id)
    if grant is None or grant.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Autorisation introuvable.")
    db.delete(grant)
    db.commit()
    return {"message": "Autorisation supprimée."}


@router.get(
    "/{course_id}/modules/{module_id}/content-preview",
    response_model=ModuleContentPreviewRead,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_module_content_preview(
    course_id: str,
    module_id: str,
    db: Session = Depends(obtenir_session),
):
    course = db.get(Course, course_id)
    module = db.get(CourseModule, module_id)
    if course is None or module is None or module.cours_id != course.id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")

    pdf_available = course_pdf_exists(course_id)
    docx_available = course_docx_exists(course_id)
    document_type = "PDF" if pdf_available else "DOCX" if docx_available else None
    document_available = pdf_available or docx_available

    preview = build_module_content_preview(
        course,
        module,
        document_type,
        document_available,
        course_pdf_path(course_id) if pdf_available else None,
    )
    if docx_available and preview["etat_contenu"] != "texte_stocke_disponible":
        source_titles = [module.titre]
        if 0 < module.ordre <= len(course.source_modules):
            source_module = course.source_modules[module.ordre - 1]
            if source_title := source_module.get("titre"):
                source_titles.append(str(source_title))
        docx_sources = extract_course_docx_module_content(
            course_docx_path(course_id),
            source_titles,
            module.ordre,
        )
        if docx_sources:
            preview["sources"].extend(docx_sources)
            preview["etat_contenu"] = "texte_docx_extrait"
    return preview


@router.post("/docx/previews", dependencies=[Depends(allow_manager)])
async def preview_course_docx(file: UploadFile = File(...)):
    return await create_docx_preview(file)


@router.post(
    "/{course_id}/documents",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_document(
    course_id: str,
    file: UploadFile = File(...),
    document_format: str = Form(...),
    source_modules_json: str = Form(default="[]"),
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    if document_format not in {"pdf", "docx", "pptx", "xlsx"}:
        raise HTTPException(status_code=400, detail="Format de document non pris en charge.")
    try:
        raw_modules = json.loads(source_modules_json)
        if not isinstance(raw_modules, list):
            raise ValueError("La table des matières doit être une liste.")
        source_modules = [CourseModuleCreate.model_validate(module) for module in raw_modules]
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        raise HTTPException(status_code=422, detail="La table des matières du document est invalide.") from error

    document_id = str(uuid4())
    ordre = max((document.ordre for document in course.documents), default=0) + 1
    nom = Path(file.filename or "").name
    if not nom or len(nom) > 255:
        raise HTTPException(status_code=400, detail="Le nom du document est invalide.")
    await save_course_document(course_id, document_id, document_format, file)
    document = CourseLocalDocument(
        id=document_id,
        cours_id=course_id,
        nom=nom,
        format=document_format,
        ordre=ordre,
        source_modules=[module.model_dump(mode="json") for module in source_modules],
        course=course,
    )
    db.add(document)
    try:
        db.commit()
        db.refresh(document)
    except SQLAlchemyError:
        db.rollback()
        delete_course_document_file(course_id, document_id, document_format)
        raise
    return CourseDocumentRead.model_validate(document).model_copy(
        update={"url": f"/api/courses/{course_id}/documents/{document.id}"}
    )


@router.get(
    "/{course_id}/documents/{document_id}",
    dependencies=[Depends(allow_user)],
)
def get_course_document(
    course_id: str,
    document_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    document = db.get(CourseLocalDocument, document_id)
    if document is None or document.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Document de cours introuvable.")
    _verifier_acces_apprenant(
        document.course, user, roles, db, source_complet_requis=True
    )
    contenu = get_course_document_content(course_id, document_id, document.format)
    if contenu is None:
        raise HTTPException(status_code=404, detail="Fichier du cours introuvable.")
    media_type = {
        "pdf": "application/pdf",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }[document.format]
    return Response(
        content=contenu,
        media_type=media_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(document.nom)}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete(
    "/{course_id}/documents/{document_id}",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def delete_course_document(
    course_id: str,
    document_id: str,
    db: Session = Depends(obtenir_session),
):
    document = db.get(CourseLocalDocument, document_id)
    if document is None or document.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Document de cours introuvable.")
    delete_course_document_file(course_id, document_id, document.format)
    db.delete(document)
    db.commit()
    return {"message": "Document supprimé."}


@router.post(
    "/{course_id}/docx",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_docx(
    course_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    await save_course_docx(course_id, file)
    course.pdf_url = None
    db.commit()
    db.refresh(course)
    return _course_read(course)


@router.post(
    "/{course_id}/pptx",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_pptx(
    course_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    await save_course_office_document(course_id, file, "pptx")
    course.pdf_url = None
    db.commit()
    db.refresh(course)
    return _course_read(course)


@router.get("/{course_id}/pptx")
def get_course_pptx(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Document PowerPoint du cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db, source_complet_requis=True)
    if not course_office_exists(course_id, "pptx"):
        raise HTTPException(status_code=404, detail="Document PowerPoint du cours introuvable.")
    path = course_office_path(course_id, "pptx")
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@router.post(
    "/{course_id}/xlsx",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_xlsx(
    course_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    await save_course_office_document(course_id, file, "xlsx")
    course.pdf_url = None
    db.commit()
    db.refresh(course)
    return _course_read(course)


@router.get("/{course_id}/xlsx")
def get_course_xlsx(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Document Excel du cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db, source_complet_requis=True)
    if not course_office_exists(course_id, "xlsx"):
        raise HTTPException(status_code=404, detail="Document Excel du cours introuvable.")
    path = course_office_path(course_id, "xlsx")
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/{course_id}/docx")
def get_course_docx(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Document DOCX du cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db, source_complet_requis=True)
    if not course_docx_exists(course_id):
        raise HTTPException(status_code=404, detail="Document DOCX du cours introuvable.")
    path = course_docx_path(course_id)
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@router.post(
    "/{course_id}/pdf",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_pdf(
    course_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(obtenir_session),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    await save_course_pdf(course_id, file)
    course.pdf_url = f"/api/courses/{course_id}/pdf"
    db.commit()
    db.refresh(course)
    return _course_read(course)


@router.get("/{course_id}/pdf", dependencies=[Depends(allow_user)])
async def get_course_pdf(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="PDF du cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db, source_complet_requis=True)

    if course.pdf_url == f"/api/courses/{course_id}/pdf":
        if not course_pdf_exists(course_id):
            raise HTTPException(status_code=404, detail="PDF du cours introuvable.")
        path = course_pdf_path(course_id)
        return FileResponse(
            path,
            media_type="application/pdf",
            headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
        )

    if not course.pdf_url:
        raise HTTPException(status_code=404, detail="PDF du cours introuvable.")
    try:
        contenu, content_type = await telecharger_document_ged(course.pdf_url)
    except GedDocumentError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from error
    if content_type != "application/pdf":
        raise HTTPException(status_code=415, detail="Le document associé au cours n’est pas un PDF.")
    return Response(
        content=contenu,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": "inline",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.put(
    "/{course_id}/modules/{module_id}/pages/{page_number}",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def upload_course_module_page(
    course_id: str,
    module_id: str,
    page_number: int,
    file: UploadFile = File(...),
    db: Session = Depends(obtenir_session),
):
    module = db.get(CourseModule, module_id)
    if module is None or module.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")

    await save_course_module_page(course_id, module_id, page_number, file)
    return {"url": f"/api/courses/{course_id}/modules/{module_id}/pages/{page_number}"}


@router.get("/{course_id}/modules/{module_id}/pages/{page_number}")
def get_course_module_page(
    course_id: str,
    module_id: str,
    page_number: int,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    module = db.get(CourseModule, module_id)
    if module is None or module.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    _verifier_acces_apprenant(course, user, roles, db)
    if not _is_manager_role(roles) and not module_is_open(module):
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")

    path = course_module_page_path(course_id, module_id, page_number)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Image de page introuvable.")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=3600"})


@router.put(
    "/{course_id}",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
async def update_course(
    course_id: str,
    course_data: CourseUpdate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course_before_update = db.get(Course, course_id)
    if course_before_update is None:
        raise HTTPException(status_code=404, detail="Cours introuvable.")
    if "administrateur_delegue_id" in course_data.model_fields_set:
        if "superadmin" not in roles and "manager" not in roles:
            raise HTTPException(
                status_code=403,
                detail="Seul le responsable du cours ou un superadministrateur peut désigner son administrateur.",
            )
        if course_data.administrateur_delegue_id:
            administrator = db.get(User, course_data.administrateur_delegue_id)
            if (
                administrator is None
                or not administrator.actif
                or not _user_has_admin_access(administrator, db)
            ):
                raise HTTPException(status_code=422, detail="L’administrateur délégué sélectionné est invalide.")
    if (
        "manager" in roles
        and not {"admin", "superadmin"}.intersection(roles)
        and {"processus_id", "ligne_id", "plan_id", "fonction_id"}
        .intersection(course_data.model_fields_set)
    ):
        plpf_data = CourseCreate(
            titre=course_data.titre or course_before_update.titre,
            processus_id=(
                course_data.processus_id
                if "processus_id" in course_data.model_fields_set
                else course_before_update.processus_id
            ),
            ligne_id=(
                course_data.ligne_id
                if "ligne_id" in course_data.model_fields_set
                else course_before_update.ligne_id
            ),
            plan_id=(
                course_data.plan_id
                if "plan_id" in course_data.model_fields_set
                else course_before_update.plan_id
            ),
            fonction_id=(
                course_data.fonction_id
                if "fonction_id" in course_data.model_fields_set
                else course_before_update.fonction_id
            ),
        )
        try:
            _, processus_id, ligne_id, _, _ = (
                CourseService._validate_course_references(db, plpf_data, gpao)
            )
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        if not manager_can_manage_plpf(
            db, user.matricule, processus_id, ligne_id
        ):
            db.rollback()
            raise HTTPException(
                status_code=403,
                detail="Le PLPF du cours ne fait pas partie de votre périmètre.",
            )
    assignation_demandee = (
        "assignation_ids" in course_data.model_fields_set
        or "assignation_id" in course_data.model_fields_set
    )
    requested_ids = (
        course_data.assignation_ids
        if "assignation_ids" in course_data.model_fields_set and course_data.assignation_ids is not None
        else ([course_data.assignation_id] if course_data.assignation_id else [])
    )
    if assignation_demandee and requested_ids and gpao is None:
        raise HTTPException(status_code=503, detail="La base GPAO n'est pas configuree.")
    assignees = _resolve_assignations(requested_ids, gpao) if assignation_demandee and gpao is not None else None
    try:
        course = CourseService.update_course(
            db,
            course_id,
            course_data,
            assignation_demandee=assignation_demandee,
            assignees=assignees,
            gpao=gpao,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    return CourseRead.model_validate(course)


@router.put(
    "/{course_id}/planification",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def update_course_publication_schedule(
    course_id: str,
    schedule: CourseScheduleUpdate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = db.get(Course, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable ou inaccessible.")
    try:
        _mettre_a_jour_assignations_planification(course, schedule, gpao, reference)
        return _course_read(
            update_course_schedule(
                db,
                course_id,
                user.id,
                schedule,
                allow_override=bool({"manager", "admin", "superadmin"} & set(roles)),
            )
        )
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error


@router.post(
    "/{course_id}/publier",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def publish_course(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    try:
        return _course_read(
            publish_course_now(
                db,
                course_id,
                user.id,
                allow_override=bool({"manager", "admin", "superadmin"} & set(roles)),
            )
        )
    except ValueError as error:
        if db.get(Course, course_id) is None:
            raise HTTPException(status_code=404, detail="Cours introuvable.") from error
        raise HTTPException(status_code=409, detail=str(error)) from error


@router.post(
    "/{course_id}/soumettre-validation",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def submit_course_for_validation(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if course.statut not in {"BROUILLON", "MODIFICATION_DEMANDEE"}:
        raise HTTPException(status_code=409, detail="Seuls les brouillons ou corrections peuvent être soumis.")

    course.statut = "SOUMIS_N1"
    course.numero_version += 1
    db.flush()
    snapshot = CourseRead.model_validate(course).model_dump(mode="json")
    db.add(
        CourseVersion(
            cours_id=course.id,
            numero_version=course.numero_version,
            snapshot=snapshot,
            soumis_par=user.id,
        )
    )
    db.commit()
    db.refresh(course)
    return CourseRead.model_validate(course)


@router.post(
    "/{course_id}/soumettre",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def resubmit_course_for_validation(
    course_id: str,
    submission: CourseResubmissionCreate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    try:
        course = submit_course(
            db,
            course_id,
            user,
            submission.matricule_validateur,
            submission.document_ids,
            allow_override=bool({"manager", "admin", "superadmin"} & set(roles)),
        )
    except ValueError as error:
        if db.get(Course, course_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=409, detail=str(error)) from error
    return CourseRead.model_validate(course)


@router.get(
    "/{course_id}/versions",
    response_model=list[CourseVersionRead],
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_versions(course_id: str, db: Session = Depends(obtenir_session)):
    if CourseService.get_course(db, course_id) is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    versions = db.scalars(
        select(CourseVersion)
        .where(CourseVersion.cours_id == course_id)
        .order_by(CourseVersion.numero_version)
    ).all()
    return versions


@validation_router.post(
    "/{course_id}/decision",
    dependencies=[Depends(RoleChecker(["chef", "chef_hierarchique", "validateur"]))],
)
def decide_course_validation(
    course_id: str,
    decision: CourseDecision,
    db: Session = Depends(obtenir_session),
    validator: User = Depends(current_user),
):
    try:
        course = decide_course(
            db,
            course_id,
            validator,
            decision.decision,
            decision.commentaire,
        )
    except ValueError as error:
        if db.get(Course, course_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=409, detail=str(error)) from error
    return CourseRead.model_validate(course)


@router.get(
    "/{course_id}/historique",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def get_course_history(
    course_id: str,
    db: Session = Depends(obtenir_session),
    manager: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    try:
        return course_history(
            db,
            course_id,
            manager,
            allow_override=bool({"manager", "admin", "superadmin"} & set(roles)),
        )
    except ValueError as error:
        if db.get(Course, course_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=403, detail=str(error)) from error


@router.post(
    "/{course_id}/valider",
    dependencies=[Depends(RoleChecker(["admin", "superadmin"]))],
)
def validate_course(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if not _can_manage_course(course, user, roles, db):
        raise HTTPException(status_code=403, detail="Seul l’administrateur désigné peut valider ce cours.")
    if course.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce cours n’est pas en attente de validation.")

    course.statut = "VALIDE_N1"
    db.add(
        CourseValidation(
            cours_id=course.id,
            niveau=1,
            statut="VALIDE_N1",
            valide_par=user.id,
        )
    )
    db.commit()
    db.refresh(course)
    return CourseRead.model_validate(course)


@router.post(
    "/{course_id}/demander-correction",
    dependencies=[Depends(RoleChecker(["admin", "superadmin"]))],
)
def request_course_correction(
    course_id: str,
    correction: CourseCorrectionRequest,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    if not _can_manage_course(course, user, roles, db):
        raise HTTPException(status_code=403, detail="Seul l’administrateur désigné peut gérer ce cours.")
    if course.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce cours n’est pas en attente de validation.")

    course.statut = "MODIFICATION_DEMANDEE"
    db.add(
        CourseValidation(
            cours_id=course.id,
            niveau=1,
            statut="CORRECTION_REQUISE",
            commentaire=correction.commentaire,
            valide_par=user.id,
        )
    )
    db.commit()
    db.refresh(course)
    return CourseRead.model_validate(course)


@router.delete(
    "/{course_id}",
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def delete_course(course_id: str, db: Session = Depends(obtenir_session)):
    try:
        success = CourseService.delete_course(db, course_id)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Ce cours est encore utilisé par d'autres données et ne peut pas être "
                "supprimé. Aucune donnée n'a été supprimée."
            ),
        ) from error
    if not success:
        raise HTTPException(status_code=404, detail="Cours introuvable")

    delete_prefix(f"courses/{course_id}/")
    return {"message": "Cours supprimé avec succès"}

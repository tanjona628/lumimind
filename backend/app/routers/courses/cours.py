"""Routes CRUD des cours."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.core.reference import obtenir_session_reference_optionnelle
from app.dependencies import RoleChecker
from app.models.entities import Course, CourseModule, CourseValidation, CourseVersion, Fonction, LigneProduction, Plan, Processus
from app.models.utilisateur import User
from app.routers.courses.dependencies import allow_manager, allow_user, current_user
from app.schemas.cours import (
    CourseCorrectionRequest,
    CourseCreateRequest,
    ModuleContentPreviewRead,
    CourseListItem,
    CourseRead,
    CourseUpdate,
    CourseVersionRead,
)
from app.services.course_service import CourseService
from app.services.course_pdf_storage import course_pdf_path, delete_course_pdf, save_course_pdf
from app.services.course_pdf_crop import (
    extract_course_pdf_crop_html,
    extract_course_pdf_page_html,
    extract_course_pdf_pages_html,
)
from app.services.course_module_page_storage import course_module_page_path, save_course_module_page
from app.services.course_module_content import build_module_content_preview
from app.services.course_docx import (
    course_docx_path,
    create_docx_preview,
    extract_course_docx_module_content,
    save_course_docx,
)
from app.services.gpao_groups import (
    GpaoGroupsConfigurationError,
    list_all_assignable_users,
    list_assignable_users,
    list_group_users,
    list_groups,
)

router = APIRouter(dependencies=[Depends(allow_user)])


def _course_read(course: Course) -> CourseRead:
    course_read = CourseRead.model_validate(course)
    if course_docx_path(course.id).is_file():
        course_read.docx_url = f"/api/courses/{course.id}/docx"
    return course_read


def _matricule_key(value: object) -> str:
    normalized = str(value or "").strip().casefold()
    if normalized.isdigit():
        return normalized.lstrip("0") or "0"
    return normalized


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


@router.get("/utilisateurs-assignables", dependencies=[Depends(allow_manager)])
async def get_assignable_course_users(
    search: str = Query("", max_length=100),
    first: int = Query(0, ge=0),
    gpao: Session = Depends(obtenir_session_gpao_optionnelle),
):
    search = search.strip()
    if search and len(search) < 2:
        raise HTTPException(status_code=422, detail="La recherche doit contenir au moins 2 caractères.")
    if gpao is None:
        raise HTTPException(status_code=503, detail="La base GPAO n'est pas configuree.")
    try:
        return list_assignable_users(gpao, search, first, 100 if not search else 10)
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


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


def _avec_libelles_plpf(db: Session, courses: list[Any]) -> list[CourseListItem]:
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
        item.processus_label = libelles_processus.get(course.processus_id, '')
        item.ligne_label = libelles_lignes.get(course.ligne_id or '', '')
        item.plan_label = libelles_plans.get(course.plan_id or '', '')
        item.fonction_label = libelles_fonctions.get(course.fonction_id or '', '')
        item.processus_source_id = sources_processus.get(course.processus_id, '')
        item.ligne_source_id = sources_lignes.get(course.ligne_id or '', '')
        item.plan_source_id = sources_plans.get(course.plan_id or '', '')
        item.fonction_source_id = sources_fonctions.get(course.fonction_id or '', '')
        items.append(item)
    return items


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
async def create_course(
    course_data: CourseCreateRequest,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
    user: User = Depends(current_user),
):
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
        return CourseRead.model_validate(course)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.get("/my-courses", dependencies=[Depends(allow_manager)])
def get_my_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    courses = CourseService.get_courses_by_user(db, user_id=user.id, skip=skip, limit=limit)
    return _avec_libelles_plpf(db, courses)


@router.get("/assigned-courses")
def get_assigned_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    if not user.matricule:
        return []
    courses = CourseService.get_assigned_courses_by_matricule(
        db, matricule=user.matricule, skip=skip, limit=limit
    )
    return _avec_libelles_plpf(db, courses)


@router.get("")
def get_courses(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
):
    courses = CourseService.get_courses(db, skip=skip, limit=limit)
    return _avec_libelles_plpf(db, courses)


@router.get("/{course_id}")
def get_course(course_id: str, db: Session = Depends(obtenir_session)):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    course_read = _course_read(course)
    processus = db.get(Processus, course.processus_id)
    course_read.processus_label = processus.libelle if processus else ''
    return course_read


@router.get(
    "/{course_id}/modules/{module_id}/content-preview",
    response_model=ModuleContentPreviewRead,
    dependencies=[Depends(allow_manager)],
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

    pdf_available = course_pdf_path(course_id).is_file()
    docx_available = course_docx_path(course_id).is_file()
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


@router.post("/{course_id}/docx", dependencies=[Depends(allow_manager)])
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


@router.get("/{course_id}/docx")
def get_course_docx(course_id: str, db: Session = Depends(obtenir_session)):
    course = db.get(Course, course_id)
    path = course_docx_path(course_id)
    if course is None or not path.is_file():
        raise HTTPException(status_code=404, detail="Document DOCX du cours introuvable.")
    return FileResponse(
        path,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/{course_id}/pdf", dependencies=[Depends(allow_manager)])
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


@router.post("/pdf/crop-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_crop(
    file: UploadFile = File(...),
    page_number: int = Query(..., ge=1),
    x: float = Query(..., ge=0, le=1),
    y: float = Query(..., ge=0, le=1),
    width: float = Query(..., gt=0, le=1),
    height: float = Query(..., gt=0, le=1),
):
    try:
        html = extract_course_pdf_crop_html(
            await file.read(), page_number, x, y, width, height
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"html": html}


@router.post("/pdf/page-text-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_page_text(
    file: UploadFile = File(...),
    page_number: int = Query(..., ge=1),
):
    try:
        html = extract_course_pdf_page_html(await file.read(), page_number)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"html": html}


@router.post("/pdf/pages-text-html", dependencies=[Depends(allow_manager)])
async def extract_course_pdf_pages_text(
    file: UploadFile = File(...),
    page_start: int = Query(..., ge=1),
    page_end: int = Query(..., ge=1),
):
    try:
        pages = extract_course_pdf_pages_html(
            await file.read(), page_start, page_end
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"pages": pages}


@router.get("/{course_id}/pdf", dependencies=[Depends(allow_user)])
def get_course_pdf(course_id: str, db: Session = Depends(obtenir_session)):
    course = db.get(Course, course_id)
    if course is None or course.pdf_url != f"/api/courses/{course_id}/pdf":
        raise HTTPException(status_code=404, detail="PDF du cours introuvable.")

    path = course_pdf_path(course_id)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="PDF du cours introuvable.")
    return FileResponse(
        path,
        media_type="application/pdf",
        headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"},
    )


@router.put(
    "/{course_id}/modules/{module_id}/pages/{page_number}",
    dependencies=[Depends(allow_manager)],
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
):
    module = db.get(CourseModule, module_id)
    if module is None or module.cours_id != course_id:
        raise HTTPException(status_code=404, detail="Module introuvable dans ce cours.")

    path = course_module_page_path(course_id, module_id, page_number)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Image de page introuvable.")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=3600"})


@router.put("/{course_id}", dependencies=[Depends(allow_manager)])
async def update_course(
    course_id: str,
    course_data: CourseUpdate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
):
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


@router.post("/{course_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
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


@router.get("/{course_id}/versions", response_model=list[CourseVersionRead])
def get_course_versions(course_id: str, db: Session = Depends(obtenir_session)):
    if CourseService.get_course(db, course_id) is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
    versions = db.scalars(
        select(CourseVersion)
        .where(CourseVersion.cours_id == course_id)
        .order_by(CourseVersion.numero_version)
    ).all()
    return versions


@router.post("/{course_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
def validate_course(
    course_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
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
):
    course = CourseService.get_course(db, course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="Cours introuvable")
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


@router.delete("/{course_id}", dependencies=[Depends(allow_manager)])
def delete_course(course_id: str, db: Session = Depends(obtenir_session)):
    try:
        success = CourseService.delete_course(db, course_id)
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

    delete_course_pdf(course_id)
    return {"message": "Cours supprimé avec succès"}

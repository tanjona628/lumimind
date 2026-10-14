"""Routes de création et de versionnement des documents GED."""

from __future__ import annotations

import uuid
import logging
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao
from app.dependencies import RoleChecker, decode_access_token
from app.models.ged import (
    CourseDocument,
    Document,
    DocumentHistory,
    DocumentVersion,
    LessonDocument,
)
from app.models.plpf import Fonction, LigneProduction, Plan, Processus
from app.routers.ged import config
from app.routers.ged.references import resolve_plpf
from app.routers.ged.serializers import document_with_labels_statement, public_document_row
from app.routers.ged.storage import document_storage_path, save_upload, storage_path, validate_upload
from app.routers.ged.utilisateur import audit
from app.services.utilisateur_service import local_user

router = APIRouter(dependencies=[Depends(RoleChecker(["manager", "admin", "superadmin"]))])
logger = logging.getLogger(__name__)


def _chemin_relatif(path: Any) -> str:
    return path.relative_to(config.STORAGE_ROOT.parent.parent).as_posix()


def _recharger(db: Session, document_id: str) -> Any:
    return db.execute(
        document_with_labels_statement().where(Document.id == document_id)
    ).first()


def _production_folder_names(
    db: Session,
    process: Processus,
    ligne_id: str | None,
    plan_id: str | None,
    fonction_id: str | None,
) -> tuple[str, str, str] | None:
    if process.libelle.strip().casefold() != "production":
        return None

    ligne = db.get(LigneProduction, ligne_id) if ligne_id else None
    plan = db.get(Plan, plan_id) if plan_id else None
    fonction = db.get(Fonction, fonction_id) if fonction_id else None
    if not ligne or not plan or not fonction:
        raise HTTPException(
            status_code=409,
            detail="La classification Production du document est incomplète.",
        )
    return ligne.libelle, plan.libelle, fonction.libelle


@router.post("/documents", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    titre: str = Form(...),
    description: str = Form(""),
    processus_id: str = Form(...),
    ligne_id: str | None = Form(None),
    plan_id: str | None = Form(None),
    fonction_id: str | None = Form(None),
    commentaire: str = Form(""),
    db: Session = Depends(obtenir_session),
    gpao: Session = Depends(obtenir_session_gpao),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    filename = validate_upload(file, config.GED_DOCUMENT_EXTENSIONS)
    document_id = str(uuid.uuid4())
    path = None
    saved = False
    try:
        references = resolve_plpf(db, gpao, processus_id, ligne_id, plan_id, fonction_id)
        process = db.get(Processus, references[0])
        if process is None:
            raise HTTPException(status_code=409, detail="Le processus local est introuvable.")
        production_levels = _production_folder_names(
            db, process, references[1], references[2], references[3]
        )
        path = document_storage_path(
            process.libelle,
            1,
            filename,
            *(production_levels or (None, None, None)),
        )
        user = local_user(db, payload)
        size, digest = await save_upload(file, path)
        saved = True

        document = Document(
            id=document_id,
            titre=titre.strip(),
            description=description.strip() or None,
            statut="ACTIF",
            processus_id=references[0],
            ligne_id=references[1],
            plan_id=references[2],
            fonction_id=references[3],
            cree_par=user.id,
        )
        db.add(document)
        db.flush()

        version = DocumentVersion(
            id=str(uuid.uuid4()),
            document_id=document.id,
            numero_version=1,
            nom_fichier=filename,
            chemin_stockage=_chemin_relatif(path),
            mime_type=file.content_type or "application/octet-stream",
            taille_octets=size,
            hash_sha256=digest,
            commentaire=commentaire.strip() or None,
            depose_par=user.id,
        )
        db.add(version)
        db.flush()

        document.version_courante_id = version.id
        audit(
            db,
            document.id,
            user.id,
            "CREATE_DOCUMENT",
            "Document créé avec la version 1.",
            version.id,
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if saved and path is not None:
            path.unlink(missing_ok=True)
        logger.warning("Contrainte GED refusant l'upload : %s", error.orig)
        raise HTTPException(
            status_code=409,
            detail=(
                "La base a refusé l'enregistrement du document. Vérifiez que les "
                "migrations GED sont appliquées et que les références PLPF sont valides."
            ),
        ) from error
    except Exception:
        db.rollback()
        if saved and path is not None:
            path.unlink(missing_ok=True)
        raise

    return public_document_row(_recharger(db, document_id))


@router.post("/documents/{document_id}/versions", status_code=status.HTTP_201_CREATED)
async def upload_version(
    document_id: str,
    file: UploadFile = File(...),
    commentaire: str = Form(""),
    db: Session = Depends(obtenir_session),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    document = db.scalar(
        select(Document)
        .where(Document.id == document_id)
        .options(selectinload(Document.versions))
    )
    if document is None or document.statut == "ARCHIVE":
        raise HTTPException(
            status_code=404, detail="Document GED introuvable ou archivé."
        )

    filename = validate_upload(file, config.GED_DOCUMENT_EXTENSIONS)
    user = local_user(db, payload)
    number = max((version.numero_version for version in document.versions), default=0) + 1
    process = db.get(Processus, document.processus_id)
    if process is None:
        raise HTTPException(status_code=409, detail="Le processus local du document est introuvable.")
    production_levels = _production_folder_names(
        db, process, document.ligne_id, document.plan_id, document.fonction_id
    )
    path = document_storage_path(
        process.libelle,
        number,
        filename,
        *(production_levels or (None, None, None)),
    )
    saved = False
    try:
        size, digest = await save_upload(file, path)
        saved = True

        version = DocumentVersion(
            id=str(uuid.uuid4()),
            document_id=document.id,
            numero_version=number,
            nom_fichier=filename,
            chemin_stockage=_chemin_relatif(path),
            mime_type=file.content_type or "application/octet-stream",
            taille_octets=size,
            hash_sha256=digest,
            commentaire=commentaire.strip() or None,
            depose_par=user.id,
        )
        db.add(version)
        db.flush()

        document.version_courante_id = version.id
        audit(db, document.id, user.id, "UPLOAD_VERSION", f"Version {number} ajoutée.", version.id)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if saved:
            path.unlink(missing_ok=True)
        raise HTTPException(status_code=409, detail="Cette version existe déjà.") from error
    except Exception:
        db.rollback()
        if saved:
            path.unlink(missing_ok=True)
        raise

    return public_document_row(_recharger(db, document_id))


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: str,
    db: Session = Depends(obtenir_session),
):
    document = db.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")

    cours_lie = db.scalar(
        select(CourseDocument.cours_id)
        .where(CourseDocument.document_id == document_id)
        .limit(1)
    )
    lecon_liee = db.scalar(
        select(LessonDocument.lecon_id)
        .where(LessonDocument.document_id == document_id)
        .limit(1)
    )
    if cours_lie or lecon_liee:
        raise HTTPException(
            status_code=409,
            detail="Ce document est utilisé dans un cours ou une leçon et ne peut pas être supprimé.",
        )

    versions = db.scalars(
        select(DocumentVersion).where(DocumentVersion.document_id == document_id)
    ).all()
    paths = [storage_path(version.chemin_stockage) for version in versions]

    try:
        document.version_courante_id = None
        db.flush()
        db.execute(delete(DocumentHistory).where(DocumentHistory.document_id == document_id))
        db.execute(delete(DocumentVersion).where(DocumentVersion.document_id == document_id))
        db.delete(document)
        db.commit()
    except Exception:
        db.rollback()
        raise

    storage_root = config.STORAGE_ROOT.resolve()
    for path in paths:
        try:
            path.unlink(missing_ok=True)
            parent = path.parent
            while parent != storage_root and parent.is_relative_to(storage_root):
                parent.rmdir()
                parent = parent.parent
        except OSError:
            logger.exception("Impossible de supprimer le fichier GED %s", path)

    return Response(status_code=status.HTTP_204_NO_CONTENT)

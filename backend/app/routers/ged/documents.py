"""Routes de création et de versionnement des documents GED."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao
from app.dependencies import RoleChecker, decode_access_token
from app.models.ged import Document, DocumentVersion
from app.routers.ged import config
from app.routers.ged.references import resolve_plpf
from app.routers.ged.serializers import document_with_labels_statement, public_document_row
from app.routers.ged.storage import save_upload, validate_upload
from app.routers.ged.utilisateur import audit
from app.services.utilisateur_service import local_user

router = APIRouter(dependencies=[Depends(RoleChecker(["manager", "admin", "superadmin"]))])


def _chemin_relatif(path: Any) -> str:
    return path.relative_to(config.STORAGE_ROOT.parent.parent).as_posix()


def _recharger(db: Session, document_id: str) -> Any:
    return db.execute(
        document_with_labels_statement().where(Document.id == document_id)
    ).first()


@router.post("/documents", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    titre: str = Form(...),
    description: str = Form(""),
    processus_id: str = Form(...),
    ligne_id: str = Form(...),
    plan_id: str = Form(...),
    fonction_id: str = Form(...),
    commentaire: str = Form(""),
    db: Session = Depends(obtenir_session),
    gpao: Session = Depends(obtenir_session_gpao),
    payload: dict[str, Any] = Depends(decode_access_token),
):
    filename = validate_upload(file)
    document_id = str(uuid.uuid4())
    path = config.STORAGE_ROOT / document_id / f"v1_{filename}"
    saved = False
    try:
        references = resolve_plpf(db, gpao, processus_id, ligne_id, plan_id, fonction_id)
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
        if saved:
            path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=409, detail="Le document ou sa version existe déjà."
        ) from error
    except Exception:
        db.rollback()
        if saved:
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

    filename = validate_upload(file)
    user = local_user(db, payload)
    number = max((version.numero_version for version in document.versions), default=0) + 1
    path = config.STORAGE_ROOT / document_id / f"v{number}_{filename}"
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

"""Routes de lecture des documents GED."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import RoleChecker
from app.models.ged import Document, DocumentHistory, DocumentVersion
from app.routers.ged.serializers import (
    document_with_labels_statement,
    public_document_row,
    public_history,
)
from app.routers.ged.storage import storage_path

router = APIRouter(dependencies=[Depends(RoleChecker(["manager", "admin", "superadmin"]))])


@router.get("/documents")
def list_documents(db: Session = Depends(obtenir_session)):
    statement = (
        document_with_labels_statement()
        .where(Document.statut != "ARCHIVE")
        .order_by(Document.cree_le.desc())
    )
    return [public_document_row(row) for row in db.execute(statement).all()]


@router.get("/documents/{document_id}")
def get_document(document_id: str, db: Session = Depends(obtenir_session)):
    row = db.execute(
        document_with_labels_statement().where(Document.id == document_id)
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")
    return public_document_row(row)


@router.get("/documents/{document_id}/history")
def get_document_history(document_id: str, db: Session = Depends(obtenir_session)):
    if db.get(Document, document_id) is None:
        raise HTTPException(status_code=404, detail="Document GED introuvable.")
    entries = db.scalars(
        select(DocumentHistory)
        .where(DocumentHistory.document_id == document_id)
        .order_by(DocumentHistory.date_action.desc())
    ).all()
    return [public_history(entry) for entry in entries]


@router.get("/documents/{document_id}/versions/{version_id}/download")
def download_version(
    document_id: str,
    version_id: str,
    db: Session = Depends(obtenir_session),
):
    version = db.scalar(
        select(DocumentVersion).where(
            DocumentVersion.document_id == document_id,
            DocumentVersion.id == version_id,
        )
    )
    if version is None:
        raise HTTPException(status_code=404, detail="Version GED introuvable.")

    path = storage_path(version.chemin_stockage)
    if not path.is_file():
        raise HTTPException(
            status_code=404, detail="Fichier de cette version introuvable."
        )
    return FileResponse(
        path, filename=version.nom_fichier, media_type=version.mime_type
    )

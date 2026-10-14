from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.ged import Document, DocumentVersion
from app.models.plpf import Fonction, LigneProduction, Plan, Processus

PlpfLabels = tuple[str | None, str | None, str | None, str | None]


def public_version(version: DocumentVersion) -> dict[str, Any]:
    return {
        "id": version.id,
        "number": version.numero_version,
        "filename": version.nom_fichier,
        "size": version.taille_octets,
        "sha256": version.hash_sha256,
        "mime_type": version.mime_type,
        "comment": version.commentaire or "",
        "uploaded_by": version.depose_par,
        "uploaded_at": version.date_upload.isoformat(),
    }


def public_document(
    document: Document,
    plpf_labels: PlpfLabels | None = None,
) -> dict[str, Any]:
    versions = sorted(document.versions, key=lambda version: version.numero_version)
    labels = plpf_labels or (None, None, None, None)
    current = next(
        (version for version in versions if version.id == document.version_courante_id),
        None,
    )
    return {
        "id": document.id,
        "titre": document.titre,
        "description": document.description or "",
        "processus_id": document.processus_id,
        "processus_label": labels[0] or document.processus_id,
        "ligne_id": document.ligne_id,
        "ligne_label": labels[1] or document.ligne_id or "",
        "plan_id": document.plan_id,
        "plan_label": labels[2] or document.plan_id or "",
        "fonction_id": document.fonction_id,
        "fonction_label": labels[3] or document.fonction_id or "",
        "created_at": document.cree_le.isoformat(),
        "created_by": document.cree_par,
        "archived": document.statut == "ARCHIVE",
        "current_version": current.numero_version if current else 0,
        "version_count": len(versions),
        "versions": [public_version(version) for version in versions],
    }


def public_history(entry: Any) -> dict[str, Any]:
    return {
        "id": entry.id,
        "action": entry.action,
        "user_id": entry.utilisateur_id,
        "date": entry.date_action.isoformat(),
        "details": entry.details.get("message", "") if entry.details else "",
    }


def document_with_labels_statement():
    """Sélection document + ses 4 libellés PLPF, versions préchargées."""
    return (
        select(
            Document,
            Processus.libelle,
            LigneProduction.libelle,
            Plan.libelle,
            Fonction.libelle,
        )
        .outerjoin(Processus, Document.processus_id == Processus.id)
        .outerjoin(LigneProduction, Document.ligne_id == LigneProduction.id)
        .outerjoin(Plan, Document.plan_id == Plan.id)
        .outerjoin(Fonction, Document.fonction_id == Fonction.id)
        .options(selectinload(Document.versions))
    )


def public_document_row(row: Any) -> dict[str, Any]:
    document, *labels = row
    return public_document(document, tuple(labels))

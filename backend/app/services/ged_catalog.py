from threading import Lock
from typing import Any

_documents: dict[str, dict[str, Any]] = {}
_lock = Lock()


def snapshot_course_documents(document_ids: list[str]) -> list[dict[str, Any]]:
    snapshots: list[dict[str, Any]] = []
    seen: set[str] = set()
    with _lock:
        for document_id in document_ids:
            if document_id in seen:
                continue
            seen.add(document_id)
            document = _documents.get(document_id)
            if document is None or document["archived"]:
                raise ValueError(f"Document GED introuvable ou archivé : {document_id}.")
            current_version = next(
                (
                    version
                    for version in document["versions"]
                    if version["number"] == document["current_version"]
                ),
                None,
            )
            if current_version is None:
                raise ValueError(f"Version courante introuvable pour le document {document_id}.")
            snapshots.append(
                {
                    "id": document["id"],
                    "titre": document["titre"],
                    "description": document["description"],
                    "version": current_version["number"],
                    "nom_fichier": current_version["filename"],
                }
            )
    return snapshots

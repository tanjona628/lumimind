from sqlalchemy.orm import Session

from app.models.ged import DocumentHistory


def audit(
    db: Session,
    document_id: str,
    utilisateur_id: str,
    action: str,
    details: str,
    version_id: str | None = None,
) -> None:
    db.add(
        DocumentHistory(
            document_id=document_id,
            version_id=version_id,
            utilisateur_id=utilisateur_id,
            action=action,
            details={"message": details},
        )
    )

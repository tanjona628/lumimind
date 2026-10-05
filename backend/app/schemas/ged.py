from datetime import datetime

from app.schemas.base import ApiModel


class DocumentVersionRead(ApiModel):
    id: str
    document_id: str
    numero_version: int
    nom_fichier: str
    mime_type: str
    taille_octets: int
    hash_sha256: str
    commentaire: str | None = None
    depose_par: str
    date_upload: datetime


class HistoryRead(ApiModel):
    id: str
    document_id: str | None = None
    version_id: str | None = None
    utilisateur_id: str
    action: str
    ip_adresse: str | None = None
    details: dict = {}
    date_action: datetime

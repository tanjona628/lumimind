from pathlib import PurePosixPath
from urllib.parse import SplitResult, unquote, urlsplit

import httpx

from app.config import settings

TAILLE_MAX_DOCUMENT = 50 * 1024 * 1024
TYPES_DOCUMENTS_GED = {
    ".pdf": ("application/pdf", {"application/pdf", "application/x-pdf"}),
    ".docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        {
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/zip",
        },
    ),
    ".pptx": (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        {
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/zip",
        },
    ),
    ".xlsx": (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        {
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/zip",
        },
    ),
}


class GedDocumentError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _origin(parsed_url: SplitResult) -> tuple[str, str, int]:
    try:
        port = parsed_url.port
    except ValueError as error:
        raise GedDocumentError(422, "Le lien GED est invalide.") from error
    default_port = 443 if parsed_url.scheme.lower() == "https" else 80
    return parsed_url.scheme.lower(), (parsed_url.hostname or "").lower(), port or default_port


def _url_document_ged(url: str) -> tuple[str, str, set[str]]:
    try:
        document_url = urlsplit(url.strip())
        base_url = urlsplit(settings.ged_base_url.strip())
    except ValueError as error:
        raise GedDocumentError(422, "Le lien GED est invalide.") from error

    if (
        base_url.scheme.lower() not in {"http", "https"}
        or not base_url.hostname
        or base_url.username
        or base_url.password
        or base_url.path not in {"", "/"}
        or base_url.query
        or base_url.fragment
    ):
        raise GedDocumentError(503, "L’adresse de base de la GED est mal configurée.")

    if (
        document_url.username
        or document_url.password
        or document_url.fragment
        or _origin(document_url) != _origin(base_url)
    ):
        raise GedDocumentError(
            422,
            "Le lien doit pointer vers la GED configurée par l’application.",
        )

    chemin_decode = unquote(document_url.path)
    segments = PurePosixPath(chemin_decode).parts
    if (
        not chemin_decode.startswith("/ged/open-files/")
        or "\\" in chemin_decode
        or "\x00" in chemin_decode
        or any(segment in {".", ".."} for segment in segments)
    ):
        raise GedDocumentError(
            422,
            "Le lien doit désigner un fichier dans /ged/open-files/.",
        )

    extension = PurePosixPath(chemin_decode).suffix.lower()
    type_document = TYPES_DOCUMENTS_GED.get(extension)
    if type_document is None:
        raise GedDocumentError(415, "Seuls les fichiers PDF, DOCX, PPTX et XLSX sont pris en charge.")

    remote_url = f"{settings.ged_base_url.rstrip('/')}{document_url.path}"
    if document_url.query:
        remote_url = f"{remote_url}?{document_url.query}"
    return remote_url, type_document[0], type_document[1]


async def telecharger_document_ged(url: str) -> tuple[bytes, str]:
    remote_url, type_attendu, types_acceptes = _url_document_ged(url)
    contenu = bytearray()
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(30.0),
            follow_redirects=False,
        ) as client:
            async with client.stream("GET", remote_url) as response:
                if 300 <= response.status_code < 400:
                    raise GedDocumentError(
                        502,
                        "La GED a redirigé le lien ; utilisez un lien direct vers le fichier.",
                    )
                if response.status_code == 404:
                    raise GedDocumentError(404, "Le document est introuvable dans la GED.")
                if response.status_code != 200:
                    raise GedDocumentError(
                        502,
                        f"La GED n’a pas pu fournir le document (statut {response.status_code}).",
                    )

                content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                if content_type and content_type not in types_acceptes | {"application/octet-stream"}:
                    raise GedDocumentError(
                        415,
                        "Le type du fichier reçu ne correspond pas à un document pris en charge.",
                    )

                taille_annoncee = response.headers.get("content-length")
                if taille_annoncee:
                    try:
                        taille = int(taille_annoncee)
                    except ValueError as error:
                        raise GedDocumentError(
                            502,
                            "La GED a renvoyé une taille de document invalide.",
                        ) from error
                    if taille > TAILLE_MAX_DOCUMENT:
                        raise GedDocumentError(
                            413,
                            "Le document GED dépasse la taille maximale de 50 Mo.",
                        )

                async for morceau in response.aiter_bytes():
                    contenu.extend(morceau)
                    if len(contenu) > TAILLE_MAX_DOCUMENT:
                        raise GedDocumentError(
                            413,
                            "Le document GED dépasse la taille maximale de 50 Mo.",
                        )
    except GedDocumentError:
        raise
    except httpx.TimeoutException as error:
        raise GedDocumentError(504, "La GED n’a pas répondu dans le délai autorisé.") from error
    except httpx.HTTPError as error:
        raise GedDocumentError(502, "Impossible de récupérer le document auprès de la GED.") from error

    return bytes(contenu), type_attendu

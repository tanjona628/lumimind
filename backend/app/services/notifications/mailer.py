"""Envoi de messages via l'API email interne."""

from __future__ import annotations

import logging
import uuid

import httpx

from app.env.env import parametres

logger = logging.getLogger(__name__)


class MailError(RuntimeError):
    """Échec de l'envoi via l'API email."""


def _formulaire_multipart(champs: dict[str, str]) -> tuple[bytes, str]:
    frontiere = f"----LumiMind{uuid.uuid4().hex}"
    parties = [
        f"--{frontiere}\r\n"
        f'Content-Disposition: form-data; name="{nom}"\r\n'
        "\r\n"
        f"{valeur}\r\n"
        for nom, valeur in champs.items()
    ]
    parties.append(f"--{frontiere}--\r\n")
    return "".join(parties).encode("utf-8"), f"multipart/form-data; boundary={frontiere}"


def envoyer_email(
    destinataire: str,
    sujet: str,
    corps_html: str,
    *,
    from_name: str | None = None,
    body_type: str = "html",
) -> None:
    url = parametres.mail_api_url.strip()
    if not url:
        logger.warning("Envoi de mail ignoré : MAIL_API_URL non configurée.")
        return
    if not destinataire.strip():
        return

    corps, content_type = _formulaire_multipart(
        {
            "to": destinataire,
            "subject": sujet,
            "body": corps_html,
            "body_type": body_type,
            "from_name": from_name or parametres.mail_from_name,
        }
    )

    try:
        response = httpx.post(
            f"{url.rstrip('/')}/sendmail",
            content=corps,
            headers={"Content-Type": content_type},
            timeout=parametres.mail_timeout_seconds,
        )
    except httpx.HTTPError as exc:
        raise MailError(f"API email injoignable : {exc}") from exc

    if response.status_code >= 400:
        raise MailError(f"API email {response.status_code} : {response.text[:500]}")
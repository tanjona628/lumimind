"""Notification du responsable lors de la création d'une réclamation."""

from __future__ import annotations

import html
import logging

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.reference import SessionReference
from app.env.env import parametres
from app.models.entities import Reclamation
from app.services.notifications.mailer import MailError, envoyer_email

logger = logging.getLogger(__name__)


def _corps_html(reclamation: Reclamation) -> str:
    e = html.escape
    cours_titre = (
        f"<br><strong>Cours :</strong> {e(reclamation.cours.titre)}"
        if reclamation.cours
        else ""
    )
    return (
        "<h2>Nouvelle réclamation</h2>"
        f"<p><strong>Processus :</strong> {e(reclamation.processus.libelle)}</p>"
        f"<p><strong>Type :</strong> {e(reclamation.type_reclamation)}</p>"
        f"<p><strong>Référence :</strong> {e(reclamation.id)}</p>"
        f"{cours_titre}"
        f"<h3>{e(reclamation.titre)}</h3>"
        f"<p>{e(reclamation.description)}</p>"
        "<p>"
        f"Déposée par {e(reclamation.utilisateur.prenom or '')} "
        f"{e(reclamation.utilisateur.nom)} le {reclamation.cree_le:%d/%m/%Y %H:%M}"
        "</p>"
        "<p>Connectez-vous à LumiMind pour consulter et traiter la réclamation.</p>"
    ).strip()


def _destinataire(responsable_matricule: str | None) -> str | None:
    if parametres.mail_test_destinataire:
        return parametres.mail_test_destinataire
    if not responsable_matricule:
        return None
    if SessionReference is None:
        logger.warning("REFERENCE_DATABASE_URL non configurée, impossible de résoudre l'email.")
        return None
    try:
        with SessionReference() as session:
            result = session.execute(
                text("SELECT email FROM email_personnel WHERE matricule = :matricule"),
                {"matricule": responsable_matricule},
            ).scalar()
        return result
    except Exception:
        logger.exception("Erreur lors de la résolution de l'email pour le matricule %s", responsable_matricule)
        return None


def notifier_responsable(
    db: Session,
    reclamation: Reclamation,
    destinataire_force: str | None = None,
) -> int:
    destinataire = destinataire_force or _destinataire(reclamation.responsable_matricule)
    if not destinataire:
        logger.info(
            "Aucun destinataire configuré pour la notification de la réclamation %s",
            reclamation.id,
        )
        return 0

    try:
        envoyer_email(
            destinataire=destinataire,
            sujet=f"Nouvelle réclamation {reclamation.id[:8]} — {reclamation.titre}",
            corps_html=_corps_html(reclamation),
        )
    except MailError:
        logger.exception(
            "Échec de l'email de notification à %s pour la réclamation %s",
            destinataire,
            reclamation.id,
        )
        return 0
    return 1
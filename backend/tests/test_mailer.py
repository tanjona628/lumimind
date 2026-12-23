import threading
from email import message_from_bytes
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app.services.notifications import mailer


def _server(reponse: int = 200) -> tuple[HTTPServer, dict[str, object]]:
    recus: dict[str, object] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            longueur = int(self.headers.get("content-length", 0))
            recus["content_type"] = self.headers.get("content-type", "")
            recus["corps"] = self.rfile.read(longueur)
            self.send_response(reponse)
            self.end_headers()
            self.wfile.write(b"ok")

        def log_message(self, *args: object) -> None:
            pass

    return HTTPServer(("127.0.0.1", 0), Handler), recus


def test_envoyer_email_envoie_un_formulaire_multipart(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    serveur, recus = _server()
    fil = threading.Thread(target=serveur.serve_forever, daemon=True)
    fil.start()
    monkeypatch.setattr(
        mailer.parametres,
        "mail_api_url",
        f"http://127.0.0.1:{serveur.server_port}/api",
    )
    try:
        mailer.envoyer_email(
            "responsable@example.test",
            "Nouvelle réclamation",
            "<p>Bonjour</p>",
        )
    finally:
        serveur.shutdown()
        serveur.server_close()
        fil.join(timeout=5)

    assert "multipart/form-data" in str(recus["content_type"])
    brut = (
        f"Content-Type: {recus['content_type']}\r\nMIME-Version: 1.0\r\n\r\n".encode()
        + bytes(recus["corps"])
    )
    message = message_from_bytes(brut)
    champs = {}
    for partie in message.walk():
        nom = partie.get_param("name", header="content-disposition")
        if nom:
            champs[nom] = partie.get_payload(decode=True).decode("utf-8")

    assert champs["to"] == "responsable@example.test"
    assert champs["subject"] == "Nouvelle réclamation"
    assert champs["body"] == "<p>Bonjour</p>"
    assert champs["body_type"] == "html"
    assert champs["from_name"] == mailer.parametres.mail_from_name


def test_envoyer_email_leve_mail_error_en_case_email(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    serveur, _ = _server(reponse=500)
    fil = threading.Thread(target=serveur.serve_forever, daemon=True)
    fil.start()
    monkeypatch.setattr(
        mailer.parametres,
        "mail_api_url",
        f"http://127.0.0.1:{serveur.server_port}/api",
    )
    try:
        with pytest.raises(mailer.MailError):
            mailer.envoyer_email(
                "responsable@example.test",
                "Nouvelle reclamation",
                "<p>Bonjour</p>",
            )
    finally:
        serveur.shutdown()
        serveur.server_close()
        fil.join(timeout=5)
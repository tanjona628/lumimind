import logging

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.core.securite import obtenir_acces_par_groupe

client = TestClient(app)


def test_controle_sante():
    reponse = client.get("/api/sante")
    assert reponse.status_code == 200
    assert reponse.json() == {"statut": "ok"}


def test_api_demarre_si_minio_est_indisponible(monkeypatch, caplog):
    def stockage_indisponible():
        raise RuntimeError("MinIO indisponible")

    monkeypatch.setattr("app.main.verify_storage_ready", stockage_indisponible)
    with caplog.at_level(logging.ERROR), TestClient(app) as api_client:
        reponse = api_client.get("/api/sante")

    assert reponse.status_code == 200
    assert reponse.json() == {"statut": "ok"}
    assert "MinIO est indisponible au démarrage" in caplog.text


def test_docs_disponibles():
    reponse = client.get("/docs")
    assert reponse.status_code == 200


def test_groupe_apprenant_donne_acces_a_espace_apprenant():
    acces = obtenir_acces_par_groupe({"groups": ["/apprenant"]})

    assert acces == {
        "role": "apprenant",
        "groupe": "/apprenant",
        "route": "/apprenant",
    }


def test_groupe_manager_donne_acces_a_espace_manager():
    acces = obtenir_acces_par_groupe({"groups": ["/manager"]})

    assert acces["role"] == "manager"
    assert acces["route"] == "/manager"


def test_groupe_admin_donne_acces_a_espace_admin():
    acces = obtenir_acces_par_groupe({"groups": ["/admin"]})

    assert acces["role"] == "admin"
    assert acces["route"] == "/admin"


def test_groupe_inconnu_est_refuse():
    try:
        obtenir_acces_par_groupe({"groups": ["/visiteur"]})
    except HTTPException as erreur:
        assert erreur.status_code == 403
    else:
        raise AssertionError("Un groupe inconnu doit etre refuse")
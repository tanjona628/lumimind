from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_controle_sante():
    reponse = client.get("/api/sante")
    assert reponse.status_code == 200
    assert reponse.json() == {"statut": "ok"}


def test_docs_disponibles():
    reponse = client.get("/docs")
    assert reponse.status_code == 200
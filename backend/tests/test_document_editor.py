from fastapi.testclient import TestClient
import pytest

from app import dependencies
from app.config import settings
from app.main import app
from app.routers import document_editor


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path):
    monkeypatch.setattr(document_editor, "STORAGE_ROOT", tmp_path)
    monkeypatch.setattr(settings, "onlyoffice_jwt_secret", "test-office-secret")
    monkeypatch.setattr(settings, "onlyoffice_backend_url", "http://host.docker.internal:8000")
    monkeypatch.setattr(settings, "onlyoffice_url", "http://localhost:8082")
    app.dependency_overrides[dependencies.decode_access_token] = lambda: {
        "sub": "manager-1",
        "resource_access": {"lumimind": {"roles": ["manager"]}},
    }
    document_editor._sessions.clear()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    document_editor._sessions.clear()


def test_session_editeur_upload_et_expose_le_fichier_a_onlyoffice(client: TestClient):
    response = client.post(
        "/api/document-editor/sessions",
        files={"file": ("support.pptx", b"presentation-source", "application/octet-stream")},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["documentServerUrl"] == "http://localhost:8082"
    assert data["config"]["documentType"] == "slide"
    assert data["config"]["document"]["fileType"] == "pptx"
    file_response = client.get(data["config"]["document"]["url"])
    assert file_response.status_code == 200
    assert file_response.content == b"presentation-source"


def test_session_editeur_refuse_les_formats_non_supportes(client: TestClient):
    response = client.post(
        "/api/document-editor/sessions",
        files={"file": ("clip.mp4", b"video-source", "video/mp4")},
    )

    assert response.status_code == 415
import base64

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat
from fastapi.testclient import TestClient
from jose import jwt

from app import dependencies
from app.config import settings
from app.main import app


private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
public_numbers = private_key.public_key().public_numbers()


def _base64url(value: int) -> str:
    raw = value.to_bytes((value.bit_length() + 7) // 8, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


PUBLIC_JWK = {
    "kty": "RSA",
    "kid": "test-key",
    "use": "sig",
    "alg": "RS256",
    "n": _base64url(public_numbers.n),
    "e": _base64url(public_numbers.e),
}


def _token(roles: list[str], groups: list[str] | None = None) -> str:
    return jwt.encode(
        {
            "iss": settings.keycloak_issuer,
            "aud": settings.keycloak_client_id,
            "sub": "user-1",
            "exp": 4_102_444_800,
            "resource_access": {settings.keycloak_client_id: {"roles": roles}},
            "groups": groups or [],
        },
        private_key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()),
        algorithm="RS256",
        headers={"kid": "test-key"},
    )


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch):
    async def fake_jwks() -> list[dict[str, str]]:
        return [PUBLIC_JWK]

    monkeypatch.setattr(dependencies, "_get_jwks", fake_jwks)
    return TestClient(app)


def test_api_refuse_une_requete_sans_bearer(client: TestClient):
    response = client.get("/api/admin/data")

    assert response.status_code == 401


def test_api_refuse_un_token_falsifie(client: TestClient):
    token = _token(["user"])
    header, payload, signature = token.split(".")
    falsified_token = f"{header}.{payload}.{'A' if signature[0] != 'A' else 'B'}{signature[1:]}"
    response = client.get(
        "/api/admin/data",
        headers={"Authorization": f"Bearer {falsified_token}"},
    )

    assert response.status_code == 401


def test_manager_est_autorise_sur_les_donnees_admin(client: TestClient):
    response = client.get(
        "/api/admin/data",
        headers={"Authorization": f"Bearer {_token(['manager'])}"},
    )

    assert response.status_code == 200


def test_admin_est_autorise_sur_les_donnees_admin(client: TestClient):
    response = client.get(
        "/api/admin/data",
        headers={"Authorization": f"Bearer {_token(['admin'])}"},
    )

    assert response.status_code == 200


def test_groupe_admin_est_autorise_sur_les_donnees_admin(client: TestClient):
    response = client.get(
        "/api/admin/data",
        headers={"Authorization": f"Bearer {_token([], [settings.keycloak_group_admin])}"},
    )

    assert response.status_code == 200


def test_apprenant_est_refuse_sur_les_donnees_admin(client: TestClient):
    response = client.get(
        "/api/admin/data",
        headers={"Authorization": f"Bearer {_token(['apprenant'])}"},
    )

    assert response.status_code == 403
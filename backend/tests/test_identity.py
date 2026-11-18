from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import Boolean, Column, MetaData, String, Table, create_engine
from sqlalchemy.orm import Session

from app import dependencies
from app.models.entities import User
from app.services.identity.utilisateur_service import local_user, matricule_from_payload
from app.services.integrations import gpao_groups


def test_matricule_from_payload_prefers_explicit_claim():
    assert matricule_from_payload(
        {"matricule": " 00123 ", "preferred_username": "other-user"}
    ) == "00123"
    assert matricule_from_payload({"preferred_username": "00123"}) == "00123"
    assert matricule_from_payload({"preferred_username": " "}) is None


def test_local_user_uses_and_syncs_explicit_matricule_claim():
    engine = create_engine("sqlite://")
    User.__table__.create(engine)

    try:
        with Session(engine) as session:
            user = local_user(
                session,
                {
                    "sub": "keycloak-subject",
                    "preferred_username": "keycloak-user",
                    "matricule": "00123",
                    "email": "user@example.test",
                },
            )
            assert user.matricule == "00123"

            user.matricule = "old-value"
            updated = local_user(
                session,
                {
                    "sub": "keycloak-subject",
                    "preferred_username": "keycloak-user",
                    "matricule": "00123",
                    "email": "user@example.test",
                },
            )
            assert updated.matricule == "00123"
    finally:
        User.__table__.drop(engine)
        engine.dispose()


def test_active_gpao_operator_matches_exact_matricule(monkeypatch: pytest.MonkeyPatch):
    engine = create_engine("sqlite://")
    metadata = MetaData()
    operators = Table(
        "operateur",
        metadata,
        Column("matricule", String, primary_key=True),
        Column("actifs", Boolean, nullable=False),
    )
    metadata.create_all(engine)

    with engine.begin() as connection:
        connection.execute(
            operators.insert(),
            [
                {"matricule": "00123", "actifs": True},
                {"matricule": "00456", "actifs": False},
            ],
        )

    monkeypatch.setattr(
        gpao_groups,
        "_operator_columns",
        lambda _: SimpleNamespace(
            matricule=operators.c.matricule,
            actifs=operators.c.actifs,
        ),
    )
    try:
        with Session(engine) as session:
            assert gpao_groups.is_active_gpao_operator(session, "00123")
            assert not gpao_groups.is_active_gpao_operator(session, "123")
            assert not gpao_groups.is_active_gpao_operator(session, "00456")
    finally:
        metadata.drop_all(engine)
        engine.dispose()


def test_get_roles_grants_learner_only_for_active_gpao_match(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(
        dependencies,
        "is_active_gpao_operator",
        lambda _gpao, matricule: matricule == "00123",
    )
    payload = {"sub": "keycloak-subject", "preferred_username": "00123"}

    assert "apprenant" in dependencies.get_roles(payload, object())
    assert "apprenant" not in dependencies.get_roles(
        {**payload, "preferred_username": "other"}, object()
    )


def test_get_roles_reports_unavailable_gpao_for_unmapped_accounts():
    with pytest.raises(HTTPException) as error:
        dependencies.get_roles(
            {"sub": "keycloak-subject", "preferred_username": "00123"},
            None,
        )

    assert error.value.status_code == 503

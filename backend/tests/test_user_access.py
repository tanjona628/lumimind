import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import settings
from app.core.base import Base
from app.dependencies import get_roles
from app.models.entities import UserRoleAssignment
from app.models.plpf import Processus
from app.schemas.user_access import ManagerPlpfScope


def _session() -> Session:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    return Session(engine)


def _payload(matricule: str) -> dict:
    return {
        "matricule": matricule,
        "resource_access": {settings.keycloak_client_id: {"roles": []}},
        "realm_access": {"roles": []},
        "groups": [],
    }


def test_user_without_application_roles_defaults_to_learner():
    with _session() as db:
        assert get_roles(_payload("40059"), db) == ["apprenant"]


def test_assigned_manager_and_admin_roles_include_learner_role():
    with _session() as db:
        db.add(
            Processus(
                id="processus-test",
                source_gpao_id="p",
                code="P",
                libelle="Processus test",
            )
        )
        db.flush()
        db.add_all(
            [
                UserRoleAssignment(
                    matricule="40059",
                    role_code="manager",
                    processus_id="processus-test",
                ),
                UserRoleAssignment(matricule="40060", role_code="admin"),
            ]
        )
        db.commit()

        assert set(get_roles(_payload("40059"), db)) == {"manager", "apprenant"}
        assert set(get_roles(_payload("40060"), db)) == {"admin", "apprenant"}


def test_manager_scope_rejects_plan_and_function_fields():
    with pytest.raises(ValidationError):
        ManagerPlpfScope(
            processus_id="processus-test",
            ligne_id="ligne-test",
            plan_id="plan-test",
            fonction_id="fonction-test",
        )

from collections.abc import Generator
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.config import settings
from app.core.base import Base, obtenir_session
from app.main import app
from app.models.entities import (
    Course,
    CourseAssignment,
    CourseModule,
    Lesson,
    Processus,
    Quiz,
    Role,
    User,
    UserRoleAssignment,
    UserRole,
)


@pytest.fixture
def access_client() -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_sessions() as session:
        manager = User(
            id="access-manager",
            keycloak_subject="access-manager-sub",
            nom="Manager",
            email="manager-access@example.test",
            matricule="M100",
        )
        learner = User(
            id="access-learner",
            keycloak_subject="access-learner-sub",
            nom="Apprenant",
            prenom="Alice",
            email="learner-access@example.test",
            matricule="E100",
        )
        other_learner = User(
            id="access-other-learner",
            keycloak_subject="access-other-sub",
            nom="Apprenant",
            prenom="Bob",
            email="other-access@example.test",
            matricule="E200",
        )
        duplicate_mat1 = User(
            id="access-duplicate-1",
            keycloak_subject="access-duplicate-1-sub",
            nom="Doublon",
            email="duplicate-1@example.test",
            matricule="E300",
        )
        duplicate_mat2 = User(
            id="access-duplicate-2",
            keycloak_subject="access-duplicate-2-sub",
            nom="Doublon",
            email="duplicate-2@example.test",
            matricule="E300",
        )
        inactive_learner = User(
            id="access-inactive",
            keycloak_subject="access-inactive-sub",
            nom="Inactif",
            email="inactive@example.test",
            matricule="E400",
            actif=False,
        )
        manager_role = Role(code="manager")
        learner_role = Role(code="apprenant")
        session.add_all([
            manager,
            learner,
            other_learner,
            duplicate_mat1,
            duplicate_mat2,
            inactive_learner,
            manager_role,
            learner_role,
        ])
        session.flush()
        session.add_all(
            [
                UserRole(user_id=manager.id, role_id=manager_role.id),
                UserRole(user_id=learner.id, role_id=learner_role.id),
                UserRole(user_id=other_learner.id, role_id=learner_role.id),
                Processus(
                    id="ACCESS_PROCESS",
                    source_gpao_id="access-process",
                    code="ACCESS_PROCESS",
                    libelle="Qualité",
                ),
                UserRoleAssignment(
                    matricule="M100",
                    role_code="manager",
                    processus_id="ACCESS_PROCESS",
                ),
            ]
        )
        session.commit()

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    identity = {"sub": "access-manager-sub"}
    roles = {"values": ["manager"]}

    def token_payload() -> dict:
        return {
            "sub": identity["sub"],
            "resource_access": {
                settings.keycloak_client_id: {"roles": roles["values"]}
            },
        }

    app.dependency_overrides[dependencies.decode_access_token] = token_payload
    app.dependency_overrides[obtenir_session] = test_session
    with TestClient(app) as client:
        client.identity = identity
        client.user_roles = roles
        client.test_sessions = test_sessions
        yield client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _set_identity(client: TestClient, subject: str, *roles: str) -> None:
    client.identity["sub"] = subject
    client.user_roles["values"] = list(roles)


def _create_published_course(client: TestClient) -> str:
    response = client.post(
        "/api/courses",
        json={"processus_id": "ACCESS_PROCESS", "titre": "Cours restreignable"},
    )
    assert response.status_code == 201, response.text
    course_id = response.json()["id"]
    lesson = client.post(
        f"/api/courses/{course_id}/lessons",
        json={
            "cours_id": course_id,
            "titre": "Contenu confidentiel",
            "ordre": 1,
            "contenu_texte": "Leçon réservée",
        },
    )
    assert lesson.status_code == 201, lesson.text
    with client.test_sessions() as session:
        course = session.get(Course, course_id)
        assert course is not None
        course.statut = "PUBLIE"
        quiz = Quiz(
            titre="Quiz du cours",
            cours_id=course_id,
            questions=[{"id": "access-q1", "type": "TRUE_FALSE", "title": "Question"}],
            settings={},
            niveau="FACILE",
            langue="fr",
            statut="PUBLIE",
            cree_par="access-manager",
        )
        session.add(quiz)
        session.commit()
    return course_id


def test_course_access_grants_restrict_content_and_can_be_revoked(access_client: TestClient):
    course_id = _create_published_course(access_client)
    assert access_client.get(f"/api/courses/{course_id}").status_code == 200

    _set_identity(access_client, "access-learner-sub", "apprenant")
    assert access_client.get("/api/courses").json() == []
    assert access_client.get(f"/api/courses/{course_id}").status_code == 404
    assert access_client.get(f"/api/courses/{course_id}/lessons").status_code == 404
    assert access_client.get("/api/quizzes/publies").json() == []

    _set_identity(access_client, "access-manager-sub", "manager")
    added = access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "E100"},
    )
    assert added.status_code == 201, added.text
    grant = added.json()
    assert grant["matricule"] == "E100"
    assert grant["prenom"] == "Alice"

    assert access_client.get(
        f"/api/courses/{course_id}/autorisations"
    ).json() == [grant]
    duplicate = access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "E100"},
    )
    assert duplicate.status_code == 409
    missing = access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "UNKNOWN"},
    )
    assert missing.status_code == 422
    ambiguous = access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "E300"},
    )
    assert ambiguous.status_code == 409
    inactive = access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "E400"},
    )
    assert inactive.status_code == 422

    _set_identity(access_client, "access-learner-sub", "apprenant")
    assert [course["id"] for course in access_client.get("/api/courses").json()] == [
        course_id
    ]
    assert access_client.get(f"/api/courses/{course_id}").status_code == 200
    assert access_client.get(f"/api/courses/{course_id}/lessons").json()[0][
        "contenu_texte"
    ] == "Leçon réservée"
    assert len(access_client.get("/api/quizzes/publies").json()) == 1

    _set_identity(access_client, "access-other-sub", "apprenant")
    assert access_client.get("/api/courses").json() == []
    assert access_client.get(f"/api/courses/{course_id}").status_code == 404
    assert access_client.get(f"/api/courses/{course_id}/lessons").status_code == 404
    assert access_client.get("/api/quizzes/publies").json() == []
    with access_client.test_sessions() as session:
        quiz_id = session.query(Quiz.id).filter(Quiz.cours_id == course_id).scalar()
    assert access_client.get(f"/api/quizzes/{quiz_id}").status_code == 404
    assert access_client.get(
        f"/api/courses/{course_id}/autorisations"
    ).status_code == 403

    _set_identity(access_client, "access-manager-sub", "manager")
    deleted = access_client.delete(
        f"/api/courses/{course_id}/autorisations/{grant['id']}"
    )
    assert deleted.status_code == 200
    _set_identity(access_client, "access-other-sub", "apprenant")
    assert access_client.get("/api/courses").json() == []
    assert access_client.get(f"/api/courses/{course_id}").status_code == 404


def test_learners_only_see_published_courses_assigned_to_their_matricule(
    access_client: TestClient,
):
    course_id = _create_published_course(access_client)
    legacy_course_id = _create_published_course(access_client)
    unassigned_course_id = _create_published_course(access_client)
    with access_client.test_sessions() as session:
        session.add(
            CourseAssignment(
                cours_id=course_id,
                utilisateur_id="access-learner",
                matricule="E100",
                nom="Alice Apprenant",
            )
        )
        legacy_course = session.get(Course, legacy_course_id)
        assert legacy_course is not None
        legacy_course.assignation_matricule = "E100"
        session.commit()

    _set_identity(access_client, "access-learner-sub", "apprenant")
    response = access_client.get("/api/courses/assigned-courses")
    assert response.status_code == 200, response.text
    assert {course["id"] for course in response.json()} == {
        course_id,
        legacy_course_id,
    }
    assert unassigned_course_id not in {course["id"] for course in response.json()}

    _set_identity(access_client, "access-other-sub", "apprenant")
    assert access_client.get("/api/courses/assigned-courses").json() == []
    assert access_client.get(f"/api/courses/{unassigned_course_id}").status_code == 404

    with access_client.test_sessions() as session:
        course = session.get(Course, course_id)
        assert course is not None
        course.statut = "BROUILLON"
        session.commit()
    _set_identity(access_client, "access-learner-sub", "apprenant")
    assert [
        course["id"]
        for course in access_client.get("/api/courses/assigned-courses").json()
    ] == [legacy_course_id]
    with access_client.test_sessions() as session:
        legacy_course = session.get(Course, legacy_course_id)
        assert legacy_course is not None
        legacy_course.statut = "BROUILLON"
        session.commit()
    assert access_client.get("/api/courses/assigned-courses").json() == []


def test_learners_only_receive_modules_whose_opening_time_has_arrived(
    access_client: TestClient,
):
    course_id = _create_published_course(access_client)
    with access_client.test_sessions() as session:
        course = session.get(Course, course_id)
        assert course is not None
        course.pdf_url = f"/api/courses/{course_id}/pdf"
        session.add_all(
            [
                CourseAssignment(
                    cours_id=course_id,
                    utilisateur_id="access-learner",
                    matricule="E100",
                    nom="Alice",
                ),
                CourseModule(
                    id="module-open",
                    cours_id=course_id,
                    titre="Module ouvert",
                    ordre=1,
                ),
                CourseModule(
                    id="module-future",
                    cours_id=course_id,
                    titre="Module futur",
                    ordre=2,
                    date_ouverture=datetime.now(timezone.utc) + timedelta(days=1),
                ),
                Lesson(
                    id="lesson-open",
                    cours_id=course_id,
                    module_id="module-open",
                    titre="Leçon ouverte",
                    ordre=1,
                    statut="PUBLIE",
                ),
                Lesson(
                    id="lesson-future",
                    cours_id=course_id,
                    module_id="module-future",
                    titre="Leçon future",
                    ordre=1,
                    statut="PUBLIE",
                ),
            ]
        )
        session.commit()

    _set_identity(access_client, "access-learner-sub", "apprenant")
    response = access_client.get(f"/api/courses/{course_id}")
    assert response.status_code == 200
    assert [module["titre"] for module in response.json()["modules"]] == ["Module ouvert"]
    assert response.json()["source_modules"] == []
    assert response.json()["pdf_url"] is None
    assigned = access_client.get("/api/courses/assigned-courses")
    assert [module["titre"] for module in assigned.json()[0]["modules"]] == ["Module ouvert"]
    lessons = access_client.get(f"/api/courses/{course_id}/lessons")
    assert [lesson["titre"] for lesson in lessons.json()] == [
        "Contenu confidentiel",
        "Leçon ouverte",
    ]
    assert access_client.get(f"/api/courses/{course_id}/pdf").status_code == 404
    assert access_client.get(
        f"/api/courses/{course_id}/modules/module-future/pages/1"
    ).status_code == 404


def test_manager_can_schedule_and_publish_a_validated_course(access_client: TestClient):
    course_id = _create_published_course(access_client)
    with access_client.test_sessions() as session:
        course = session.get(Course, course_id)
        assert course is not None
        course.statut = "VALIDE_N1"
        session.add(
            CourseModule(
                id="module-to-schedule",
                cours_id=course_id,
                titre="Module programmé",
                ordre=1,
            )
        )
        session.commit()

    publication = datetime.now(timezone.utc) + timedelta(days=2)
    opening = publication + timedelta(hours=1)
    scheduled = access_client.put(
        f"/api/courses/{course_id}/planification",
        json={
            "date_publication_prevue": publication.isoformat(),
            "modules": [
                {
                    "id": "module-to-schedule",
                    "date_ouverture": opening.isoformat(),
                }
            ],
        },
    )
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["statut"] == "PLANIFIE"
    assert scheduled.json()["modules"][0]["date_ouverture"] is not None

    published = access_client.post(f"/api/courses/{course_id}/publier", json={})
    assert published.status_code == 200, published.text
    assert published.json()["statut"] == "PUBLIE"
    assert published.json()["date_publication_prevue"] is None


def test_only_course_manager_can_manage_matricule_access(access_client: TestClient):
    course_id = _create_published_course(access_client)
    _set_identity(access_client, "access-learner-sub", "apprenant")
    assert access_client.post(
        f"/api/courses/{course_id}/autorisations",
        json={"matricule": "E200"},
    ).status_code == 403
    assert access_client.get(
        f"/api/courses/{course_id}/autorisations"
    ).status_code == 403


def test_employee_search_and_batch_grants_are_atomic(access_client: TestClient):
    course_id = _create_published_course(access_client)
    search = access_client.get("/api/courses/employes", params={"recherche": "Alice"})
    assert search.status_code == 200
    assert search.json()[0]["matricule"] == "E100"
    assert search.json()[0]["prenom"] == "Alice"
    assert access_client.get(
        "/api/courses/employes", params={"recherche": "no-match"}
    ).json() == []

    batch = access_client.post(
        f"/api/courses/{course_id}/autorisations/batch",
        json={"matricules": ["E100", "E200"]},
    )
    assert batch.status_code == 201, batch.text
    assert [item["matricule"] for item in batch.json()["ajoutes"]] == ["E100", "E200"]
    current = access_client.get(f"/api/courses/{course_id}/autorisations").json()

    invalid_batch = access_client.post(
        f"/api/courses/{course_id}/autorisations/batch",
        json={"matricules": ["M100", "UNKNOWN"]},
    )
    assert invalid_batch.status_code == 422
    assert access_client.get(f"/api/courses/{course_id}/autorisations").json() == current
    duplicate_batch = access_client.post(
        f"/api/courses/{course_id}/autorisations/batch",
        json={"matricules": ["E100", "E100"]},
    )
    assert duplicate_batch.status_code == 422

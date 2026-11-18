from collections.abc import Generator
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import dependencies
from app.core.base import Base, obtenir_session
from app.main import app
from app.models.entities import (
    Course,
    CourseConsultation,
    Processus,
    Quiz,
    QuizAttempt,
    User,
)
from app.routers.courses.dependencies import current_user


def test_manager_dashboard_reports_unique_learners_and_records_course_opening() -> None:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_sessions() as session:
        manager = User(
            id="manager-1",
            keycloak_subject="manager-subject",
            nom="Manager",
            email="manager@example.test",
        )
        learner = User(
            id="learner-1",
            keycloak_subject="learner-subject",
            nom="Learner",
            email="learner@example.test",
        )
        other_manager = User(
            id="manager-2",
            keycloak_subject="other-manager-subject",
            nom="Other manager",
            email="other-manager@example.test",
        )
        process = Processus(
            id="process-1",
            source_gpao_id="source-process-1",
            code="TEST",
            libelle="Test",
        )
        session.add_all([manager, learner, other_manager, process])
        session.flush()
        course = Course(
            id="course-1",
            titre="Cours publié",
            processus_id=process.id,
            cree_par=manager.id,
            statut="PUBLIE",
        )
        quiz = Quiz(
            id="quiz-1",
            titre="Quiz du cours",
            cours_id=course.id,
            cree_par=manager.id,
            statut="PUBLIE",
        )
        other_course = Course(
            id="course-2",
            titre="Cours privé d’un autre manager",
            processus_id=process.id,
            cree_par=other_manager.id,
            statut="PUBLIE",
        )
        session.add_all([course, quiz, other_course])
        session.flush()
        session.add_all(
            [
                CourseConsultation(cours_id=course.id, utilisateur_id=learner.id),
                QuizAttempt(
                    quiz_id=quiz.id,
                    utilisateur_id=learner.id,
                    reponses={},
                    note_sur_20=15,
                ),
                QuizAttempt(
                    quiz_id=quiz.id,
                    utilisateur_id=learner.id,
                    reponses={},
                    note_sur_20=17,
                ),
            ]
        )
        session.commit()

    def test_session() -> Generator[Session, None, None]:
        with test_sessions() as session:
            yield session

    app.dependency_overrides[obtenir_session] = test_session
    app.dependency_overrides[dependencies.get_roles] = lambda: ["manager"]
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(id="manager-1")
    try:
        with TestClient(app) as client:
            response = client.get("/api/admin/dashboard/apprentissage")
            assert response.status_code == 200
            data = response.json()
            assert data["cours_publies"] == 1
            assert data["consultations_apprenants"] == 1
            assert data["quiz_publies"] == 1
            assert data["participants_quiz"] == 1
            assert data["cours"][0]["apprenants_ayant_consulte"] == 1
            assert data["quiz"][0]["apprenants_ayant_soumis"] == 1
            assert data["quiz"][0]["tentatives_soumises"] == 2

            app.dependency_overrides[dependencies.get_roles] = lambda: ["apprenant"]
            app.dependency_overrides[current_user] = lambda: SimpleNamespace(
                id="learner-1",
                matricule=None,
            )
            first_open = client.post("/api/courses/course-1/consultations")
            second_open = client.post("/api/courses/course-1/consultations")
            assert first_open.status_code == 204
            assert second_open.status_code == 204

            with test_sessions() as session:
                total = session.scalar(
                    select(func.count(CourseConsultation.id)).where(
                        CourseConsultation.cours_id == "course-1",
                        CourseConsultation.utilisateur_id == "learner-1",
                    )
                )
            assert total == 1
    finally:
        app.dependency_overrides.clear()
        engine.dispose()

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.base import Base
from app.models.entities import Course, CourseModule, Processus, Quiz, User
from app.routers.courses import cours as courses_router
from app.schemas.cours import CourseScheduleModule, CourseScheduleUpdate
from app.services.courses.course_publication_service import (
    publish_due_courses,
    learner_has_course_access,
    update_course_schedule,
)


@pytest.fixture
def planning_session():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        user = User(
            id="schedule-manager",
            keycloak_subject="schedule-manager",
            nom="Manager",
            email="schedule-manager@example.test",
        )
        process = Processus(
            id="schedule-process",
            source_gpao_id="schedule-process",
            code="SCHEDULE",
            libelle="Planification",
        )
        session.add_all([user, process])
        session.flush()
        course = Course(
            id="scheduled-course",
            titre="Cours planifié",
            processus_id=process.id,
            cree_par=user.id,
            statut="VALIDE_N1",
        )
        session.add(course)
        session.flush()
        module = CourseModule(
            id="scheduled-module",
            cours_id=course.id,
            titre="Module 1",
            ordre=1,
        )
        session.add(module)
        session.commit()
        yield session, course.id, module.id, user.id
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_scheduled_course_publishes_when_due(planning_session):
    session, course_id, module_id, manager_id = planning_session
    publication = datetime.now(timezone.utc) + timedelta(days=2)
    opening = publication + timedelta(hours=1)

    course = update_course_schedule(
        session,
        course_id,
        manager_id,
        CourseScheduleUpdate(
            date_publication_prevue=publication,
            modules=[
                CourseScheduleModule(id=module_id, date_ouverture=opening),
            ],
        ),
    )
    assert course.statut == "PLANIFIE"
    assert course.modules[0].date_ouverture is not None

    course.date_publication_prevue = datetime.now(timezone.utc) - timedelta(minutes=1)
    session.commit()
    assert publish_due_courses(session) == 1
    session.refresh(course)
    assert course.statut == "PUBLIE"
    assert course.publie_le is not None


def test_scheduling_a_course_does_not_schedule_its_quizzes(planning_session):
    session, course_id, module_id, manager_id = planning_session
    selected_quiz = Quiz(
        id="selected-schedule-quiz",
        titre="Quiz à planifier",
        cours_id=course_id,
        statut="VALIDE_N1",
        cree_par=manager_id,
        questions=[],
        settings={},
    )
    other_quiz = Quiz(
        id="other-schedule-quiz",
        titre="Autre quiz",
        cours_id=course_id,
        statut="BROUILLON",
        cree_par=manager_id,
        questions=[],
        settings={},
    )
    session.add_all([selected_quiz, other_quiz])
    session.commit()
    publication = datetime.now(timezone.utc) + timedelta(days=2)

    update_course_schedule(
        session,
        course_id,
        manager_id,
        CourseScheduleUpdate(
            date_publication_prevue=publication,
            modules=[CourseScheduleModule(id=module_id)],
        ),
    )

    session.refresh(selected_quiz)
    session.refresh(other_quiz)
    assert selected_quiz.statut == "VALIDE_N1"
    assert selected_quiz.date_publication_prevue is None
    assert other_quiz.statut == "BROUILLON"
    assert other_quiz.date_publication_prevue is None


def test_schedule_requires_validated_course_and_exact_modules(planning_session):
    session, course_id, module_id, manager_id = planning_session
    course = session.get(Course, course_id)
    assert course is not None
    course.statut = "BROUILLON"
    session.commit()

    with pytest.raises(ValueError, match="validé"):
        update_course_schedule(
            session,
            course_id,
            manager_id,
            CourseScheduleUpdate(
                date_publication_prevue=datetime.now(timezone.utc) + timedelta(days=1),
                modules=[CourseScheduleModule(id=module_id)],
            ),
        )

    with pytest.raises(ValueError, match="exactement"):
        update_course_schedule(
            session,
            course_id,
            manager_id,
            CourseScheduleUpdate(modules=[]),
        )


def test_course_end_date_closes_course_and_associated_quiz_access(planning_session):
    session, course_id, module_id, manager_id = planning_session
    course = session.get(Course, course_id)
    assert course is not None
    quiz = Quiz(
        id="course-end-date-quiz",
        titre="Quiz associé",
        cours_id=course_id,
        statut="VALIDE_N1",
        cree_par=manager_id,
        questions=[],
        settings={},
    )
    session.add(quiz)
    session.commit()
    access_end = datetime.now(timezone.utc) + timedelta(days=2)

    updated = update_course_schedule(
        session,
        course_id,
        manager_id,
        CourseScheduleUpdate(
            date_fin_acces=access_end,
            modules=[CourseScheduleModule(id=module_id)],
        ),
    )

    assert updated.date_fin_acces is not None
    assert updated.date_fin_acces.replace(tzinfo=timezone.utc) == access_end
    session.refresh(quiz)
    assert quiz.settings["availableUntil"] == access_end.isoformat()
    assert quiz.duree_minutes is None

    updated.statut = "PUBLIE"
    updated.date_fin_acces = datetime.now(timezone.utc) - timedelta(seconds=1)
    learner = User(
        id="expired-course-learner",
        keycloak_subject="expired-course-learner",
        nom="Apprenant",
        email="expired-course-learner@example.test",
    )
    assert not learner_has_course_access(updated, learner)


def test_course_audience_is_resolved_and_validates_the_course(
    planning_session, monkeypatch
):
    session, course_id, _, _ = planning_session
    course = session.get(Course, course_id)
    assert course is not None
    course.statut = "BROUILLON"
    monkeypatch.setattr(
        courses_router,
        "_resolve_assignations",
        lambda user_ids, gpao: [
            {"id": user_id, "matricule": user_id, "nom": "Apprenant"}
            for user_id in user_ids
        ],
    )
    monkeypatch.setattr(
        courses_router,
        "_resolve_group_assignations",
        lambda group_ids, reference, gpao: [
            {"id": "40002", "matricule": "40002", "nom": "Membre du groupe"}
        ],
    )
    schedule = CourseScheduleUpdate(
        assignation_ids=["40001"],
        assignation_groupe_ids=["group-1"],
        assigner_tous_utilisateurs=False,
        assignation_exclue_ids=[],
    )

    courses_router._mettre_a_jour_assignations_planification(
        course,
        schedule,
        gpao=object(),
        reference=object(),
    )

    assert course.statut == "VALIDE_N1"
    assert [
        (assignment.utilisateur_id, assignment.matricule)
        for assignment in course.assignations
    ] == [("40001", "40001"), ("40002", "40002")]
    assert course.assignation_utilisateur_ids == ["40001"]
    assert course.assignation_groupe_ids == ["group-1"]


def test_course_audience_rejects_empty_assignment(
    planning_session,
):
    session, course_id, _, _ = planning_session
    course = session.get(Course, course_id)
    assert course is not None
    schedule = CourseScheduleUpdate(
        assignation_ids=[],
        assignation_groupe_ids=[],
        assigner_tous_utilisateurs=False,
        assignation_exclue_ids=[],
    )

    with pytest.raises(HTTPException) as error:
        courses_router._mettre_a_jour_assignations_planification(
            course,
            schedule,
            gpao=object(),
            reference=None,
        )

    assert error.value.status_code == 422


def test_module_cannot_open_before_scheduled_course(planning_session):
    session, course_id, module_id, manager_id = planning_session
    publication = datetime.now(timezone.utc) + timedelta(days=2)

    with pytest.raises(ValueError, match="avant la publication"):
        update_course_schedule(
            session,
            course_id,
            manager_id,
            CourseScheduleUpdate(
                date_publication_prevue=publication,
                modules=[
                    CourseScheduleModule(
                        id=module_id,
                        date_ouverture=publication - timedelta(minutes=1),
                    ),
                ],
            ),
        )

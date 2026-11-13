from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.base import Base
from app.models.entities import Course, CourseModule, Processus, User
from app.schemas.cours import CourseScheduleModule, CourseScheduleUpdate
from app.services.courses.course_publication_service import (
    publish_due_courses,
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

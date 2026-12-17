from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.base import Base
from app.models.entities import EvaluationTest, Processus, Survey, User
from app.routers.surveys import _survey_has_access
from app.schemas.entities import PublicationScheduleUpdate
from app.services.assessments.assessment_publication_service import (
    publish_due_assessments,
    update_survey_schedule,
)


def test_due_surveys_and_tests_are_published():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    publication = datetime.now(timezone.utc) - timedelta(minutes=1)
    with Session(engine) as session:
        user = User(
            id="assessment-scheduler",
            keycloak_subject="assessment-scheduler",
            nom="Manager",
            email="assessment-scheduler@example.test",
        )
        process = Processus(
            id="assessment-process",
            source_gpao_id="assessment-process",
            code="ASSESSMENT",
            libelle="Evaluation",
        )
        session.add_all([user, process])
        session.flush()
        survey = Survey(
            id="scheduled-survey",
            titre="Sondage programme",
            settings={"title": "Sondage programme"},
            questions=[{"id": "question-1"}],
            statut="PLANIFIE",
            date_publication_prevue=publication,
            cree_par=user.id,
        )
        test = EvaluationTest(
            id="scheduled-test",
            titre="Test programme",
            type_test="COGNITIF",
            processus_id=process.id,
            questions=[{"id": "question-1"}],
            statut="PLANIFIE",
            date_publication_prevue=publication,
            cree_par=user.id,
        )
        session.add_all([survey, test])
        session.commit()

        assert publish_due_assessments(session) == 2
        session.refresh(survey)
        session.refresh(test)
        assert survey.statut == "PUBLIE"
        assert test.statut == "PUBLIE"
        assert survey.publie_le is not None
        assert test.publie_le is not None

    Base.metadata.drop_all(engine)
    engine.dispose()


def test_survey_can_be_scheduled_without_an_audience_assignment():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        user = User(
            id="survey-schedule-manager",
            keycloak_subject="survey-schedule-manager",
            nom="Manager",
            email="survey-schedule-manager@example.test",
        )
        survey = Survey(
            id="audience-survey",
            titre="Sondage",
            settings={"title": "Sondage", "managerCreation": {"classification": {}}},
            questions=[{"id": "question-1"}],
            statut="VALIDE_N1",
            cree_par=user.id,
        )
        session.add_all([user, survey])
        session.commit()

        updated = update_survey_schedule(
            session,
            survey.id,
            user.id,
            PublicationScheduleUpdate(
                date_publication_prevue=datetime.now(timezone.utc) + timedelta(days=1),
            ),
        )
        assert updated.statut == "PLANIFIE"
        assert updated.settings["managerCreation"] == {"classification": {}}

    Base.metadata.drop_all(engine)
    engine.dispose()


def test_survey_without_an_assignment_is_accessible_to_learners():
    survey = Survey(
        id="unassigned-survey",
        titre="Sondage sans assignation",
        settings={"managerCreation": {"classification": {}}},
        questions=[],
        statut="PUBLIE",
        cree_par="manager",
    )
    learner = User(
        id="survey-learner",
        keycloak_subject="survey-learner-subject",
        nom="Apprenant",
        email="survey-learner@example.test",
    )

    assert _survey_has_access(None, survey, learner, {})

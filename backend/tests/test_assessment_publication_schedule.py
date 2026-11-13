from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.base import Base
from app.models.entities import EvaluationTest, Processus, Survey, User
from app.services.assessments.assessment_publication_service import publish_due_assessments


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

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.base import Base
from app.models.entities import Quiz, User
from app.schemas.entities import QuizPublicationScheduleUpdate
from app.services.assessments.quiz_publication_service import (
    unpublish_expired_quizzes,
    update_quiz_schedule,
)


def test_published_quiz_can_receive_an_end_date_without_changing_assignments():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        user = User(
            id="publication-end-manager",
            keycloak_subject="publication-end-manager",
            nom="Manager",
            email="publication-end-manager@example.test",
        )
        quiz = Quiz(
            id="published-quiz-end-date",
            titre="QCM publié",
            statut="PUBLIE",
            publie_le=datetime.now(timezone.utc),
            cree_par=user.id,
            questions=[],
            settings={},
        )
        session.add_all([user, quiz])
        session.commit()

        end_date = datetime.now(timezone.utc) + timedelta(days=1)
        updated = update_quiz_schedule(
            session,
            quiz.id,
            user.id,
            QuizPublicationScheduleUpdate(date_fin_publication=end_date),
            [],
        )

        assert updated.statut == "PUBLIE"
        assert updated.date_fin_publication is not None
        assert updated.date_fin_publication.replace(tzinfo=timezone.utc) == end_date
        assert updated.assignations == []

    engine.dispose()


def test_quiz_is_unpublished_when_its_publication_end_date_is_reached():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        user = User(
            id="expired-quiz-manager",
            keycloak_subject="expired-quiz-manager",
            nom="Manager",
            email="expired-quiz-manager@example.test",
        )
        expired = Quiz(
            id="expired-quiz",
            titre="QCM expiré",
            statut="PUBLIE",
            publie_le=datetime.now(timezone.utc) - timedelta(days=1),
            date_fin_publication=datetime.now(timezone.utc) - timedelta(seconds=1),
            cree_par=user.id,
            questions=[],
            settings={},
        )
        future = Quiz(
            id="future-quiz",
            titre="QCM actif",
            statut="PUBLIE",
            date_fin_publication=datetime.now(timezone.utc) + timedelta(days=1),
            cree_par=user.id,
            questions=[],
            settings={},
        )
        session.add_all([user, expired, future])
        session.commit()

        assert unpublish_expired_quizzes(session) == 1
        session.refresh(expired)
        session.refresh(future)
        assert expired.statut == "VALIDE_N1"
        assert expired.date_fin_publication is None
        assert expired.publie_le is None
        assert future.statut == "PUBLIE"

    engine.dispose()


def test_quiz_end_date_expires_at_six_am_the_day_after_the_selected_date():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    expiry = datetime(2026, 11, 29, 3, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        user = User(
            id="next-morning-quiz-manager",
            keycloak_subject="next-morning-quiz-manager",
            nom="Manager",
            email="next-morning-quiz-manager@example.test",
        )
        quiz = Quiz(
            id="next-morning-expiry-quiz",
            titre="QCM disponible jusqu’au lendemain matin",
            statut="PUBLIE",
            publie_le=datetime(2026, 11, 28, 5, 0, tzinfo=timezone.utc),
            date_fin_publication=expiry,
            cree_par=user.id,
            questions=[],
            settings={},
        )
        session.add_all([user, quiz])
        session.commit()

        assert (
            unpublish_expired_quizzes(
                session,
                now=datetime(2026, 11, 29, 2, 59, tzinfo=timezone.utc),
            )
            == 0
        )
        assert (
            unpublish_expired_quizzes(
                session,
                now=datetime(2026, 11, 29, 3, 0, tzinfo=timezone.utc),
            )
            == 1
        )
        session.refresh(quiz)
        assert quiz.statut == "VALIDE_N1"

    engine.dispose()

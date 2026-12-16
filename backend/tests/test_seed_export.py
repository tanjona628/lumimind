import json

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app.core.base import Base
from app.models.entities import (
    Course,
    CourseAssignment,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizAttemptSession,
    User,
)
from app.routers.quizzes import _quiz_question_tracking, _score_quiz
from app.seed.seed import (
    DEMO_GAME_TITLE,
    EXPORT_COLUMNS,
    build_50_learner_demo_game,
    calculate_spc_statistics,
    load_seed_games,
    seed_export_test_data,
    write_json_games,
)


def test_seed_reference_has_four_valid_spc_games_and_exports_individual_json(tmp_path):
    games = load_seed_games()
    assert [len(game.attempts) for game in games] == [21, 21, 21, 21]
    assert len({attempt.matricule for game in games for attempt in game.attempts}) == 84

    metrics = [
        calculate_spc_statistics([attempt.total_note for attempt in game.attempts])
        for game in games
    ]
    assert [round(item["average"], 2) for item in metrics] == [12.81, 14.38, 19.19, 16.71]
    assert [round(item["average_moving_range"], 2) for item in metrics] == [2.15, 1.50, 1.00, 0.85]
    assert [round(item["estimated_sigma"], 2) for item in metrics] == [1.91, 1.33, 0.89, 0.75]
    assert [round(item["lower_limit"], 2) for item in metrics] == [7.09, 10.39, 16.53, 14.45]
    assert [round(item["upper_limit"], 2) for item in metrics] == [18.53, 18.37, 21.85, 18.97]
    assert [round(item["sample_std_dev"], 2) for item in metrics] == [5.43, 1.02, 0.68, 0.96]
    assert [round(item["cpk"], 2) for item in metrics] == [-0.21, 0.10, 1.95, 1.20]
    assert [round(item["ppk"], 2) for item in metrics] == [-0.07, 0.12, 2.55, 0.95]
    assert [round(item["ratio"], 2) for item in metrics] == [0.35, 1.30, 1.30, 0.79]
    assert [
        round(item["percentage_at_or_above_threshold"], 2)
        for item in metrics
    ] == [71.43, 76.19, 100.00, 100.00]
    assert metrics[0]["out_of_limits"] == list(range(8, 14))
    assert metrics[1]["out_of_limits"] == []
    assert metrics[2]["out_of_limits"] == []
    assert metrics[3]["out_of_limits"] == []

    output_paths = write_json_games(tmp_path, games)
    assert len(output_paths) == 4
    for game, output_path in zip(games, output_paths):
        exported = json.loads(output_path.read_text(encoding="utf-8"))
        assert len(exported) == 21
        assert tuple(exported[0]) == EXPORT_COLUMNS
        assert exported[0]["Nom QCM"] == game.title
        assert isinstance(exported[0]["Matricule"], int)
        assert isinstance(exported[0]["Total note"], int)
        assert all(
            row["Total note"] == sum(row[f"Q{index}"] for index in range(1, 11))
            for row in exported
        )


def test_export_seed_creates_only_fake_data_and_is_idempotent():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    games = load_seed_games()

    with session_factory.begin() as db:
        first = seed_export_test_data(db, games)
        second = seed_export_test_data(db, games)

        assert first == second
        assert db.scalar(select(func.count(User.id))) == 85
        assert db.scalar(select(func.count(CourseAssignment.cours_id))) == 84
        assert db.scalar(select(func.count(Quiz.id))) == 4
        assert db.scalar(select(func.count(QuizAssignment.id))) == 84
        assert db.scalar(select(func.count(QuizAttempt.id))) == 84
        assert db.scalar(select(func.count(QuizAttemptSession.id))) == 84
        assert db.scalar(select(func.count(User.id)).where(~User.email.endswith("@example.test"))) == 0
        assert first["submitted_count_per_quiz"] == 21
        assert first["pending_count_per_quiz"] == 0

        course = db.get(Course, first["course_id"])
        assert course is not None
        assert course.titre == "Formation Qualité"
        assert course.statut == "PUBLIE"
        assert {assignment.nom for assignment in course.assignations} == {
            attempt.nom_complet for game in games for attempt in game.attempts
        }

        users_by_id = {user.id: user for user in db.scalars(select(User)).all()}
        for game, quiz_id in zip(games, first["quiz_ids"]):
            quiz = db.get(Quiz, quiz_id)
            assert quiz is not None
            assert quiz.titre == game.title
            assert quiz.statut == "PUBLIE"
            assert quiz.settings["maxScore"] == 20
            assert quiz.settings["passingScore"] == 14
            assert len(quiz.questions) == 10
            assert all(question["points"] == 2 for question in quiz.questions)
            assert all(
                [option["earnedPoints"] for option in question["options"]] == [0, 1, 2]
                for question in quiz.questions
            )
            assert len(quiz.assignations) == 21
            attempts = db.scalars(
                select(QuizAttempt).where(QuizAttempt.quiz_id == quiz_id)
            ).all()
            assert len(attempts) == 21
            attempts_by_matricule = {
                users_by_id[attempt.utilisateur_id].matricule: attempt for attempt in attempts
            }
            assert set(attempts_by_matricule) == {
                attempt.matricule for attempt in game.attempts
            }

            sessions = db.scalars(
                select(QuizAttemptSession).where(QuizAttemptSession.quiz_id == quiz_id)
            ).all()
            sessions_by_user = {attempt_session.utilisateur_id: attempt_session for attempt_session in sessions}
            for seed_attempt in game.attempts:
                attempt = attempts_by_matricule[seed_attempt.matricule]
                assert float(attempt.note_sur_20) == seed_attempt.total_note
                assert _score_quiz(quiz, attempt.reponses) == seed_attempt.total_note
                question_results = _quiz_question_tracking(quiz, attempt.reponses)
                assert [result["points_obtenus"] for result in question_results] == list(
                    seed_attempt.question_points
                )
                assert sum(result["points_obtenus"] for result in question_results) == attempt.note_sur_20
                attempt_session = sessions_by_user[attempt.utilisateur_id]
                assert int(
                    (attempt_session.soumise_le - attempt_session.demarree_le).total_seconds()
                ) == seed_attempt.elapsed_seconds

    engine.dispose()


def test_seed_adds_50_learner_demo_quiz_with_varied_scores(tmp_path):
    demo_game = build_50_learner_demo_game()
    scores = [attempt.total_note for attempt in demo_game.attempts]
    assert len(demo_game.attempts) == 50
    assert set(range(21)).issubset(scores)
    assert all(sum(attempt.question_points) == attempt.total_note for attempt in demo_game.attempts)

    output_paths = write_json_games(tmp_path, (demo_game,))
    exported = json.loads(output_paths[0].read_text(encoding="utf-8"))
    assert len(exported) == 50
    assert {row["Total note"] for row in exported} >= set(range(21))
    assert all(row["Note QCM"] == 20 for row in exported)

    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    games = (*load_seed_games(), demo_game)
    with session_factory.begin() as db:
        first = seed_export_test_data(db, games)
        second = seed_export_test_data(db, games)
        assert first == second
        assert first["participant_counts_per_quiz"] == [21, 21, 21, 21, 50]
        assert db.scalar(select(func.count(Quiz.id))) == 5

        quiz_id = first["quiz_ids"][-1]
        quiz = db.get(Quiz, quiz_id)
        assert quiz is not None
        attempts = db.scalars(select(QuizAttempt).where(QuizAttempt.quiz_id == quiz_id)).all()
        assert len(attempts) == 50
        assert {int(attempt.note_sur_20) for attempt in attempts} == set(range(21))
        assert all(_score_quiz(quiz, attempt.reponses) == attempt.note_sur_20 for attempt in attempts)
        assert quiz.titre == DEMO_GAME_TITLE

    engine.dispose()

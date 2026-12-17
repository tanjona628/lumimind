"""Génère et insère les données fictives des jeux SPC et du QCM de démonstration de l’export détaillé.

Depuis le dossier backend :
  python -m app.seed.seed --print
  python -m app.seed.seed --json app/seed/generated  # cinq fichiers, un par QCM
  infisical run --env=dev -- python -m app.seed.seed --insert
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import statistics
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

QUESTION_COUNT = 10
MAX_SCORE = 20
PASSING_SCORE = 14
SEED_NAMESPACE = uuid.UUID("cc717f48-0e22-4ff2-a62b-79a84e305fd6")
SEED_PREFIX = "seed-qcm-export-v1"
COURSE_ID = str(uuid.uuid5(SEED_NAMESPACE, "course"))
PROCESS_ID = str(uuid.uuid5(SEED_NAMESPACE, "process"))
CREATOR_ID = str(uuid.uuid5(SEED_NAMESPACE, "creator"))
SEED_SOURCE = Path(__file__).with_name("Seeds 3 jeux.txt")
ORANGE_SEED_SOURCE = Path(__file__).with_name("Jeu 4 orange.txt")
EXPORT_COLUMNS = (
    "Nom cours",
    "Nom QCM",
    "Processus",
    "Matricule",
    "Nom et prénom",
    "Date début",
    "Date fin",
    "Temps utilisé",
    "Statut",
    "Note QCM",
    "Seuil note",
    "Total note",
    *(f"Q{index}" for index in range(1, QUESTION_COUNT + 1)),
)
GAME_SPECS = {
    1: ("quiz-diagnostic", "QCM-1 — CATASTROPHE"),
    2: ("quiz-approfondissement", "QCM-2 — MOYEN"),
    3: ("quiz-ameliore", "QCM-3 — MEILLEUR"),
    4: ("quiz-orange", "QCM-4 — ORANGE"),
}
DEMO_GAME_KEY = "quiz-demo-50"
DEMO_GAME_TITLE = "QCM Démonstration — 50 apprenants"
INTEGER_COLUMNS = (
    "Matricule",
    "Note QCM",
    "Seuil note",
    "Total note",
    *(f"Q{index}" for index in range(1, QUESTION_COUNT + 1)),
)


@dataclass(frozen=True)
class SeedAttempt:
    row: dict[str, str]
    started_at: datetime
    submitted_at: datetime
    elapsed_seconds: int
    question_points: tuple[int, ...]

    @property
    def matricule(self) -> str:
        return self.row["Matricule"]

    @property
    def nom_complet(self) -> str:
        return self.row["Nom et prénom"]

    @property
    def total_note(self) -> int:
        return int(self.row["Total note"])


@dataclass(frozen=True)
class SeedGame:
    number: int
    key: str
    title: str
    attempts: tuple[SeedAttempt, ...]


def calculate_spc_statistics(
    scores: list[int],
    threshold: float = PASSING_SCORE,
) -> dict[str, Any]:
    if len(scores) < 2:
        raise ValueError("Il faut au moins deux notes pour calculer les statistiques SPC.")

    average = statistics.mean(scores)
    moving_ranges = [abs(current - previous) for previous, current in zip(scores, scores[1:])]
    average_moving_range = statistics.mean(moving_ranges)
    estimated_sigma = average_moving_range / 1.1284
    sample_std_dev = statistics.stdev(scores)
    if estimated_sigma == 0 or sample_std_dev == 0:
        raise ValueError("Les notes doivent varier pour calculer Cpk et Ppk.")

    lower_limit = average - 3 * estimated_sigma
    upper_limit = average + 3 * estimated_sigma
    cpk = (average - threshold) / (3 * estimated_sigma)
    ppk = (average - threshold) / (3 * sample_std_dev)
    return {
        "average": average,
        "average_moving_range": average_moving_range,
        "estimated_sigma": estimated_sigma,
        "lower_limit": lower_limit,
        "upper_limit": upper_limit,
        "sample_std_dev": sample_std_dev,
        "cpk": cpk,
        "ppk": ppk,
        "ratio": ppk / cpk if cpk else math.inf,
        "percentage_at_or_above_threshold": (
            sum(score >= threshold for score in scores) / len(scores) * 100
        ),
        "out_of_limits": [
            index
            for index, score in enumerate(scores, start=1)
            if score < lower_limit or score > upper_limit
        ],
        "moving_ranges": moving_ranges,
    }


def _parse_attempt(fields: list[str], game_number: int) -> SeedAttempt:
    if len(fields) != len(EXPORT_COLUMNS):
        raise ValueError(
            f"Le jeu {game_number} contient une ligne avec {len(fields)} colonnes "
            f"au lieu de {len(EXPORT_COLUMNS)}."
        )
    row = dict(zip(EXPORT_COLUMNS, fields))
    if row["Statut"] != "Terminé":
        raise ValueError(f"Le matricule {row['Matricule']} n’a pas le statut « Terminé ».")
    if int(row["Note QCM"]) != MAX_SCORE or int(row["Seuil note"]) != PASSING_SCORE:
        raise ValueError("Chaque QCM de référence doit avoir un maximum de 20 et un seuil de 14.")

    question_points = tuple(int(row[f"Q{index}"]) for index in range(1, QUESTION_COUNT + 1))
    total_note = int(row["Total note"])
    if any(points not in (0, 1, 2) for points in question_points):
        raise ValueError(f"Les points des questions doivent être 0, 1 ou 2 ({row['Matricule']}).")
    if sum(question_points) != total_note:
        raise ValueError(f"Les réponses de {row['Matricule']} ne totalisent pas sa note.")

    started_at = datetime.strptime(row["Date début"], "%d/%m/%Y %H:%M").replace(
        tzinfo=timezone.utc
    )
    displayed_end = datetime.strptime(row["Date fin"], "%d/%m/%Y %H:%M").replace(
        tzinfo=timezone.utc
    )
    duration = datetime.strptime(row["Temps utilisé"], "%H:%M:%S")
    elapsed_seconds = duration.hour * 3600 + duration.minute * 60 + duration.second
    submitted_at = started_at + timedelta(seconds=elapsed_seconds)
    if submitted_at.strftime("%d/%m/%Y %H:%M") != displayed_end.strftime("%d/%m/%Y %H:%M"):
        raise ValueError(
            f"La durée et la date de fin ne concordent pas pour {row['Matricule']}."
        )
    return SeedAttempt(row, started_at, submitted_at, elapsed_seconds, question_points)


def _validate_game_requirements(games: tuple[SeedGame, ...]) -> None:
    if len(games) != 4 or {game.number for game in games} != {1, 2, 3, 4}:
        raise ValueError("Les fichiers de référence doivent contenir exactement les quatre jeux.")

    for game in games:
        if len(game.attempts) != 21:
            raise ValueError(f"Le jeu {game.number} doit contenir exactement 21 participants.")
        if len({attempt.matricule for attempt in game.attempts}) != 21:
            raise ValueError(f"Les matricules du jeu {game.number} doivent être uniques.")
        if len({attempt.nom_complet for attempt in game.attempts}) != 21:
            raise ValueError(f"Les noms du jeu {game.number} doivent être uniques.")
        submitted_at = [attempt.submitted_at for attempt in game.attempts]
        if submitted_at != sorted(submitted_at):
            raise ValueError(f"Les lignes du jeu {game.number} doivent être triées par date de fin.")

    scores = [[attempt.total_note for attempt in game.attempts] for game in games]
    first, second, third = (
        calculate_spc_statistics(game_scores)
        for game_scores in scores[:3]
    )

    catastrophe = scores[0]
    low_positions = list(range(7, 13))
    if any(
        not 15 <= score <= 17
        for index, score in enumerate(catastrophe)
        if index not in low_positions
    ):
        raise ValueError("Le jeu 1 doit avoir 15 notes de 15 à 17 autour du groupe faible.")
    if any(not 2 <= catastrophe[index] <= 5 for index in low_positions):
        raise ValueError("Les positions 8 à 13 du jeu 1 doivent être comprises entre 2 et 5.")
    if any(
        abs(right - left) > 2
        for group in (catastrophe[:7], catastrophe[13:])
        for left, right in zip(group, group[1:])
    ):
        raise ValueError("Les groupes homogènes du jeu 1 ne doivent pas varier de plus de 2.")
    if any(catastrophe[index] >= first["lower_limit"] for index in low_positions):
        raise ValueError("Les six notes faibles du jeu 1 doivent être sous le LCI.")
    if (
        first["out_of_limits"] != list(range(8, 14))
        or first["cpk"] >= 0
        or first["ratio"] >= 0.75
    ):
        raise ValueError("Les critères SPC du jeu 1 ne sont pas respectés.")

    if (
        any(not 13 <= score <= 16 for score in scores[1])
        or not 14.3 <= second["average"] <= 15.5
        or not 75 <= second["percentage_at_or_above_threshold"] <= 85
        or max(second["moving_ranges"]) > 3
        or second["out_of_limits"]
        or second["cpk"] >= 1
        or not 0.75 <= second["ratio"] <= 1.3
    ):
        raise ValueError("Les critères SPC du jeu 2 ne sont pas respectés.")

    if (
        any(not 18 <= score <= 20 for score in scores[2])
        or not 18.8 <= third["average"] <= 19.5
        or third["percentage_at_or_above_threshold"] != 100
        or max(third["moving_ranges"]) > 2
        or third["out_of_limits"]
        or third["cpk"] < 1.33
        or third["ratio"] < 0.85
    ):
        raise ValueError("Les critères SPC du jeu 3 ne sont pas respectés.")


def load_seed_games(
    path: Path = SEED_SOURCE,
    orange_path: Path = ORANGE_SEED_SOURCE,
) -> tuple[SeedGame, ...]:
    """Charge et valide les quatre jeux issus de leurs fichiers de référence."""
    raw_rows: dict[int, list[list[str]]] = {}
    current_game: int | None = None
    reading_table = False

    for line in path.read_text(encoding="utf-8-sig").splitlines():
        if line.startswith("JEU "):
            try:
                current_game = int(line.split("—", 1)[0].split()[1])
            except (IndexError, ValueError) as error:
                raise ValueError(f"En-tête de jeu invalide : {line}") from error
            raw_rows[current_game] = []
            reading_table = False
            continue

        fields = next(csv.reader([line], delimiter="\t"))
        if tuple(fields) == EXPORT_COLUMNS:
            reading_table = True
            continue
        if not reading_table:
            continue
        if current_game is None or len(fields) != len(EXPORT_COLUMNS) or not fields[3].isdigit():
            reading_table = False
            continue
        raw_rows[current_game].append(fields)

    if set(raw_rows) != {1, 2, 3}:
        raise ValueError("Le fichier des trois jeux doit contenir les jeux 1, 2 et 3.")

    orange_rows = []
    orange_header_found = False
    reading_orange_table = False
    for line in orange_path.read_text(encoding="utf-8-sig").splitlines():
        fields = next(csv.reader([line], delimiter="\t"))
        if tuple(fields) == EXPORT_COLUMNS:
            if orange_header_found:
                raise ValueError("Le fichier du jeu 4 contient plusieurs en-têtes.")
            orange_header_found = True
            reading_orange_table = True
            continue
        if not reading_orange_table:
            continue
        if len(fields) != len(EXPORT_COLUMNS) or not fields[3].isdigit():
            reading_orange_table = False
            continue
        orange_rows.append(fields)
    if not orange_header_found:
        raise ValueError("Le fichier du jeu 4 ne contient pas les colonnes d’export attendues.")
    raw_rows[4] = orange_rows

    games = []
    for number, (key, title) in GAME_SPECS.items():
        ordered_attempts = []
        for fields in raw_rows.get(number, []):
            attempt = _parse_attempt(fields, number)
            if ordered_attempts and attempt.submitted_at <= ordered_attempts[-1].submitted_at:
                previous = ordered_attempts[-1]
                offset = previous.submitted_at + timedelta(seconds=1) - attempt.submitted_at
                adjusted_start = attempt.started_at + offset
                adjusted_end = attempt.submitted_at + offset
                # Preserve source order when end dates share the same displayed minute.
                if (
                    adjusted_start.strftime("%d/%m/%Y %H:%M") != attempt.row["Date début"]
                    or adjusted_end.strftime("%d/%m/%Y %H:%M") != attempt.row["Date fin"]
                ):
                    raise ValueError(
                        f"Les horaires de {attempt.matricule} empêchent de préserver l’ordre des lignes."
                    )
                attempt = SeedAttempt(
                    attempt.row,
                    adjusted_start,
                    adjusted_end,
                    attempt.elapsed_seconds,
                    attempt.question_points,
                )
            ordered_attempts.append(attempt)
        attempts = tuple(ordered_attempts)
        games.append(SeedGame(number, key, title, attempts))
    result = tuple(games)
    _validate_game_requirements(result)
    all_matricules = [
        attempt.matricule
        for game in result
        for attempt in game.attempts
    ]
    if len(all_matricules) != len(set(all_matricules)):
        raise ValueError("Les matricules doivent être uniques entre les trois jeux.")
    return result


def build_50_learner_demo_game() -> SeedGame:
    """Construit un QCM autonome de 50 faux apprenants, avec des notes de 0 à 20."""
    scores = tuple(range(MAX_SCORE + 1)) * 2 + (3, 6, 9, 12, 15, 18, 19, 20)
    attempts = []
    for index, score in enumerate(scores, start=1):
        matricule = f"{990000 + index}"
        started_at = datetime(2026, 1, 1, 9, tzinfo=timezone.utc) + timedelta(days=index - 1)
        elapsed_seconds = 12 * 60 + ((index - 1) * 83) % (45 * 60)
        submitted_at = started_at + timedelta(seconds=elapsed_seconds)
        question_points = tuple(
            max(0, min(2, score - 2 * question_index))
            for question_index in range(QUESTION_COUNT)
        )
        if len(question_points) != QUESTION_COUNT or sum(question_points) != score:
            raise ValueError(f"Impossible de répartir la note fictive du matricule {matricule}.")

        row = {
            "Nom cours": "Formation Qualité",
            "Nom QCM": DEMO_GAME_TITLE,
            "Processus": "Administration",
            "Matricule": matricule,
            "Nom et prénom": f"Apprenant fictif {index:03d}",
            "Date début": started_at.strftime("%d/%m/%Y %H:%M"),
            "Date fin": submitted_at.strftime("%d/%m/%Y %H:%M"),
            "Temps utilisé": (
                f"{elapsed_seconds // 3600:02}:"
                f"{elapsed_seconds % 3600 // 60:02}:"
                f"{elapsed_seconds % 60:02}"
            ),
            "Statut": "Terminé",
            "Note QCM": str(MAX_SCORE),
            "Seuil note": str(PASSING_SCORE),
            "Total note": str(score),
            **{
                f"Q{question_index}": str(points)
                for question_index, points in enumerate(question_points, start=1)
            },
        }
        attempts.append(
            SeedAttempt(
                row=row,
                started_at=started_at,
                submitted_at=submitted_at,
                elapsed_seconds=elapsed_seconds,
                question_points=question_points,
            )
        )
    return SeedGame(5, DEMO_GAME_KEY, DEMO_GAME_TITLE, tuple(attempts))


def _stable_id(key: str) -> str:
    return str(uuid.uuid5(SEED_NAMESPACE, key))


def _question_set(quiz_key: str) -> list[dict[str, Any]]:
    questions = []
    for index in range(1, QUESTION_COUNT + 1):
        question_id = _stable_id(f"{quiz_key}-question-{index}")
        options = [
            {
                "id": _stable_id(f"{quiz_key}-question-{index}-points-{points}"),
                "label": f"{points} point" if points == 1 else f"{points} points",
                "score": points / 2,
                "earnedPoints": points,
            }
            for points in range(3)
        ]
        questions.append(
            {
                "id": question_id,
                "type": "SINGLE_CHOICE",
                "title": f"Question fictive {index} : points obtenus ?",
                "description": "",
                "required": True,
                "points": 2,
                "options": options,
                "correctOptionIds": [options[2]["id"]],
                "correctAnswer": "",
            }
        )
    return questions


def _fake_user_values(attempt: SeedAttempt) -> dict[str, str]:
    surname, _, given_name = attempt.nom_complet.partition(" ")
    if not given_name:
        raise ValueError(f"Le nom fictif de {attempt.matricule} doit contenir prénom et nom.")
    return {
        "id": _stable_id(f"user-{attempt.matricule}"),
        "keycloak_subject": f"{SEED_PREFIX}-user-{attempt.matricule}",
        "nom": surname,
        "prenom": given_name,
        "email": f"apprenant-{attempt.matricule}@example.test",
        "matricule": attempt.matricule,
    }


def _ensure_fake_user(db: Any, values: dict[str, str], User: Any) -> Any:
    from sqlalchemy import select

    user = db.get(User, values["id"])
    subject_owner = db.scalar(
        select(User).where(User.keycloak_subject == values["keycloak_subject"])
    )
    if subject_owner is not None and subject_owner.id != values["id"]:
        raise RuntimeError("Un compte existant utilise déjà un identifiant réservé au seed.")
    if (
        user is not None
        and user.keycloak_subject != values["keycloak_subject"]
        and not user.keycloak_subject.startswith(f"{SEED_PREFIX}-user-")
    ):
        raise RuntimeError("Collision avec un compte existant; aucune donnée n'a été modifiée.")
    if user is None:
        user = User(**values)
        db.add(user)
    else:
        user.keycloak_subject = values["keycloak_subject"]
        for field_name in ("nom", "prenom", "email", "matricule"):
            setattr(user, field_name, values[field_name])
        user.actif = True
    return user


def _ensure_process(db: Any, Processus: Any) -> Any:
    from sqlalchemy import select

    source_id = f"{SEED_PREFIX}-process"
    code = "LUMIMIND_EXPORT_TEST"
    process = db.get(Processus, PROCESS_ID)
    for field_name, value in (("source_gpao_id", source_id), ("code", code)):
        owner = db.scalar(select(Processus).where(getattr(Processus, field_name) == value))
        if owner is not None and owner.id != PROCESS_ID:
            raise RuntimeError("Un processus existant utilise déjà un identifiant réservé au seed.")
    if process is None:
        process = Processus(
            id=PROCESS_ID,
            source_gpao_id=source_id,
            code=code,
            libelle="Administration",
            actif=True,
        )
        db.add(process)
    elif process.source_gpao_id != source_id or process.code != code:
        raise RuntimeError("Collision avec un processus existant; aucune donnée n'a été modifiée.")
    else:
        process.libelle = "Administration"
        process.actif = True
    return process


def _ensure_course(db: Any, Course: Any, process: Any, creator: Any, published_at: datetime) -> Any:
    course = db.get(Course, COURSE_ID)
    if course is not None and (
        course.processus_id != process.id or course.cree_par != creator.id
    ):
        raise RuntimeError("Collision avec un cours existant; aucune donnée n'a été modifiée.")
    values = {
        "titre": "Formation Qualité",
        "description": "Données entièrement fictives destinées à valider l’export détaillé et les cartes SPC.",
        "objectifs": "Tester quatre distributions SPC et un QCM de démonstration à 50 apprenants.",
        "public_cible": "Participants fictifs de test",
        "niveau": "INTERMEDIAIRE",
        "processus_id": process.id,
        "statut": "PUBLIE",
        "publie_le": published_at,
        "cree_par": creator.id,
        "assignation_utilisateur_ids": [],
        "assigner_tous_utilisateurs": False,
    }
    if course is None:
        course = Course(id=COURSE_ID, **values)
        db.add(course)
    else:
        for field_name, value in values.items():
            setattr(course, field_name, value)
    return course


def _build_answers(
    questions: list[dict[str, Any]],
    attempt: SeedAttempt,
) -> dict[str, str]:
    answers: dict[str, str] = {}
    for question, points in zip(questions, attempt.question_points):
        option = question["options"][points]
        answers[question["id"]] = option["id"]
    return answers


def seed_export_test_data(
    db: Any,
    games: tuple[SeedGame, ...] | None = None,
) -> dict[str, Any]:
    """Crée ou actualise exclusivement les enregistrements réservés à ce seed."""
    from sqlalchemy import delete, select

    from app.models.entities import (
        Course,
        CourseAssignment,
        Processus,
        Quiz,
        QuizAssignment,
        QuizAttempt,
        QuizAttemptSession,
        User,
    )

    games = games or load_seed_games()
    attempts = [attempt for game in games for attempt in game.attempts]
    creator_values = {
        "id": CREATOR_ID,
        "keycloak_subject": f"{SEED_PREFIX}-manager",
        "nom": "Gestionnaire fictif",
        "prenom": "Export test",
        "email": "gestionnaire.export@example.test",
        "matricule": f"{SEED_PREFIX}-manager",
    }
    creator = _ensure_fake_user(db, creator_values, User)
    fake_users_by_matricule = {
        attempt.matricule: _ensure_fake_user(db, _fake_user_values(attempt), User)
        for attempt in attempts
    }
    db.flush()

    process = _ensure_process(db, Processus)
    db.flush()
    published_at = min(attempt.started_at for attempt in attempts)
    course = _ensure_course(db, Course, process, creator, published_at)
    db.flush()
    course.assignations.clear()
    db.flush()
    course.assignation_utilisateur_ids = [attempt.matricule for attempt in attempts]
    for attempt in attempts:
        course.assignations.append(
            CourseAssignment(
                utilisateur_id=attempt.matricule,
                matricule=attempt.matricule,
                nom=attempt.nom_complet,
            )
        )

    old_seed_user_ids = set(
        db.scalars(
            select(User.id).where(User.keycloak_subject.like(f"{SEED_PREFIX}-user-%"))
        ).all()
    )
    seeded_user_ids = old_seed_user_ids | {
        user.id for user in fake_users_by_matricule.values()
    }
    quiz_ids = []
    for game in games:
        quiz_id = _stable_id(game.key)
        questions = _question_set(game.key)
        quiz = db.get(Quiz, quiz_id)
        if quiz is not None and (
            quiz.cours_id != course.id or quiz.cree_par != creator.id
        ):
            raise RuntimeError("Collision avec un QCM existant; aucune donnée n'a été modifiée.")
        assigned_matricules = [attempt.matricule for attempt in game.attempts]
        values = {
            "titre": game.title,
            "description": "QCM fictif généré à partir du jeu SPC de référence.",
            "cours_id": course.id,
            "questions": questions,
            "settings": {
                "maxScore": MAX_SCORE,
                "passingGrade": PASSING_SCORE / MAX_SCORE * 100,
                "passingScore": PASSING_SCORE,
                "scoreMode": "CUSTOM",
                "gradingMethod": "HIGHEST",
                "attemptsAllowed": 1,
                "questionBank": False,
                "assignedUserIds": assigned_matricules,
            },
            "niveau": "INTERMEDIAIRE",
            "langue": "fr",
            "duree_minutes": 30,
            "statut": "PUBLIE",
            "publie_le": published_at,
            "cree_par": creator.id,
        }
        if quiz is None:
            quiz = Quiz(id=quiz_id, **values)
            db.add(quiz)
        else:
            for field_name, value in values.items():
                setattr(quiz, field_name, value)
        db.flush()
        quiz.assignations.clear()
        db.flush()
        for attempt in game.attempts:
            quiz.assignations.append(
                QuizAssignment(
                    utilisateur_id=attempt.matricule,
                    matricule=attempt.matricule,
                    nom=attempt.nom_complet,
                )
            )
        db.execute(
            delete(QuizAttempt).where(
                QuizAttempt.quiz_id == quiz_id,
                QuizAttempt.utilisateur_id.in_(seeded_user_ids),
            )
        )
        db.execute(
            delete(QuizAttemptSession).where(
                QuizAttemptSession.quiz_id == quiz_id,
                QuizAttemptSession.utilisateur_id.in_(seeded_user_ids),
            )
        )
        for attempt in game.attempts:
            user = fake_users_by_matricule[attempt.matricule]
            answers = _build_answers(questions, attempt)
            db.add(
                QuizAttempt(
                    quiz_id=quiz_id,
                    utilisateur_id=user.id,
                    reponses=answers,
                    note_sur_20=attempt.total_note,
                    soumise_le=attempt.submitted_at,
                )
            )
            db.add(
                QuizAttemptSession(
                    quiz_id=quiz_id,
                    utilisateur_id=user.id,
                    demarree_le=attempt.started_at,
                    soumise_le=attempt.submitted_at,
                )
            )
        quiz_ids.append(quiz_id)

    db.flush()
    return {
        "course_id": course.id,
        "quiz_ids": quiz_ids,
        "fake_user_count": len(fake_users_by_matricule) + 1,
        "participant_counts_per_quiz": [len(game.attempts) for game in games],
        "assigned_count_per_quiz": min(len(game.attempts) for game in games),
        "submitted_count_per_quiz": min(len(game.attempts) for game in games),
        "pending_count_per_quiz": 0,
    }


def insert_into_db(games: tuple[SeedGame, ...]) -> dict[str, Any]:
    from app.config import parametres
    from app.core.base import sessionLocale

    if not parametres.debug:
        raise RuntimeError("Insertion refusée : ce seed ne peut pas être exécuté en mode production.")
    with sessionLocale.begin() as db:
        return seed_export_test_data(db, games)


def _json_row(game: SeedGame, attempt: SeedAttempt) -> dict[str, Any]:
    row: dict[str, Any] = dict(attempt.row)
    row["Nom QCM"] = game.title
    for column in INTEGER_COLUMNS:
        row[column] = int(row[column])
    return row


def write_json_games(directory: Path, games: tuple[SeedGame, ...]) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    paths = []
    for game in games:
        filename = f"qcm-{game.number}-{game.title.split('—', 1)[1].strip().lower()}.json"
        output_path = directory / filename
        rows = [_json_row(game, attempt) for attempt in game.attempts]
        output_path.write_text(
            json.dumps(rows, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        paths.append(output_path)
    return paths


def print_games(games: tuple[SeedGame, ...]) -> None:
    for game in games:
        scores = [attempt.total_note for attempt in game.attempts]
        metrics = calculate_spc_statistics(scores)
        print(
            f"{game.title}: {len(game.attempts)} participants | "
            f"moyenne {metrics['average']:.2f}, MR̄ {metrics['average_moving_range']:.2f}, "
            f"σ̂ {metrics['estimated_sigma']:.2f}, LCI {metrics['lower_limit']:.2f}, "
            f"LCS {metrics['upper_limit']:.2f}, s {metrics['sample_std_dev']:.2f}, "
            f"Cpk {metrics['cpk']:.2f}, Ppk {metrics['ppk']:.2f}, "
            f"ratio {metrics['ratio']:.2f}, "
            f"{metrics['percentage_at_or_above_threshold']:.1f}% ≥ {PASSING_SCORE}, "
            f"hors limites {metrics['out_of_limits']}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument(
        "--insert",
        action="store_true",
        help="insère les données dans la base de développement (interdit en mode production)",
    )
    actions.add_argument("--print", action="store_true", help="affiche les statistiques sans modifier la base")
    actions.add_argument(
        "--json",
        metavar="DOSSIER",
        help="écrit trois fichiers JSON, un par jeu, dans le dossier indiqué",
    )
    args = parser.parse_args()

    games = (*load_seed_games(), build_50_learner_demo_game())
    if args.insert:
        summary = insert_into_db(games)
        print(
            f"Cours {summary['course_id']} créé/actualisé avec {len(summary['quiz_ids'])} QCM, "
            f"{summary['fake_user_count']} comptes fictifs (créateur inclus), "
            f"{summary['participant_counts_per_quiz']} tentatives terminées par QCM."
        )
    elif args.json:
        paths = write_json_games(Path(args.json), games)
        for path in paths:
            print(f"{path}")
    else:
        print_games(games)


if __name__ == "__main__":
    main()

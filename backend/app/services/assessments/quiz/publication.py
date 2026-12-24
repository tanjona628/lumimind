from copy import deepcopy
import secrets
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Course,
    CourseAssignment,
    Quiz,
    QuizAssignment,
    QuizPublicationCycle,
    QuizPublicationCycleAssignment,
)
from app.schemas.entities import QuizPublicationScheduleUpdate


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _prepare_random_question_points(quiz: Quiz) -> None:
    settings = dict(quiz.settings or {})
    if settings.get("scoreMode") != "RANDOM":
        return
    questions = quiz.questions or []
    if not questions:
        return
    max_score = float(settings.get("maxScore", 20))
    total_hundredths = round(max_score * 100)
    existing_points = settings.get("questionPoints")
    if isinstance(existing_points, dict) and set(existing_points) == {
        question["id"] for question in questions
    }:
        values = list(existing_points.values())
        if (
            all(
                isinstance(value, (int, float))
                and not isinstance(value, bool)
                and 0 <= value <= max_score
                for value in values
            )
            and abs(sum(values) - max_score) <= 0.001
            and max(values) - min(values) <= 0.010001
        ):
            return

    base, remainder = divmod(total_hundredths, len(questions))
    extra_indices = set(secrets.SystemRandom().sample(range(len(questions)), remainder))
    points = [
        (base + (1 if index in extra_indices else 0)) / 100
        for index in range(len(questions))
    ]
    settings["questionPoints"] = {
        question["id"]: point for question, point in zip(questions, points)
    }
    quiz.settings = settings


def _demarrer_cycle_publication(
    db: Session,
    quiz: Quiz,
    published_at: datetime,
) -> QuizPublicationCycle:
    last_number = db.scalar(
        select(func.max(QuizPublicationCycle.numero)).where(
            QuizPublicationCycle.quiz_id == quiz.id
        )
    ) or 0
    cycle = QuizPublicationCycle(
        quiz_id=quiz.id,
        numero=last_number + 1,
        titre=quiz.titre,
        questions=deepcopy(quiz.questions or []),
        settings=deepcopy(quiz.settings or {}),
        publie_le=published_at,
    )
    cycle.assignations = [
        QuizPublicationCycleAssignment(
            utilisateur_id=assignment.utilisateur_id,
            matricule=assignment.matricule,
            nom=assignment.nom,
        )
        for assignment in quiz.assignations
    ]
    db.add(cycle)
    db.flush()
    return cycle


def _terminer_cycle_publication(
    db: Session,
    quiz: Quiz,
    unpublished_at: datetime,
) -> None:
    cycle = db.scalar(
        select(QuizPublicationCycle)
        .where(
            QuizPublicationCycle.quiz_id == quiz.id,
            QuizPublicationCycle.depublie_le.is_(None),
        )
        .order_by(QuizPublicationCycle.numero.desc())
        .limit(1)
    )
    if cycle is not None:
        cycle.depublie_le = unpublished_at


def cycle_publication_actif(
    db: Session,
    quiz: Quiz,
) -> QuizPublicationCycle | None:
    return db.scalar(
        select(QuizPublicationCycle)
        .where(
            QuizPublicationCycle.quiz_id == quiz.id,
            QuizPublicationCycle.depublie_le.is_(None),
        )
        .order_by(QuizPublicationCycle.numero.desc())
        .limit(1)
    )


def _publish_associated_course(
    db: Session,
    quiz: Quiz,
    published_at: datetime,
) -> None:
    course_id = quiz.cours_id or (quiz.settings or {}).get("courseId")
    if not course_id:
        return

    course = db.get(Course, str(course_id))
    if course is None or course.statut not in {"VALIDE_N1", "PLANIFIE", "PUBLIE"}:
        return

    _synchroniser_assignations_cours_quiz(db, course, quiz, include_quiz=True)
    if course.statut == "PUBLIE":
        return
    course.statut = "PUBLIE"
    course.publie_le = published_at
    course.date_publication_prevue = None


def _synchroniser_assignations_cours_quiz(
    db: Session,
    course: Course,
    quiz: Quiz,
    *,
    include_quiz: bool,
) -> None:
    quizzes = db.scalars(
        select(Quiz).where(Quiz.statut == "PUBLIE", Quiz.id != quiz.id)
    ).all()
    if include_quiz:
        quizzes.append(quiz)

    assignations: dict[str, QuizAssignment] = {}
    for associated_quiz in quizzes:
        associated_course_id = associated_quiz.cours_id or (
            associated_quiz.settings or {}
        ).get("courseId")
        if str(associated_course_id or "") != course.id:
            continue
        for assignation in associated_quiz.assignations:
            assignations.setdefault(assignation.utilisateur_id, assignation)

    ordered_assignations = sorted(
        assignations.values(),
        key=lambda item: (item.nom, item.matricule or "", item.utilisateur_id),
    )
    course.assignations = [
        CourseAssignment(
            cours_id=course.id,
            utilisateur_id=assignation.utilisateur_id,
            matricule=assignation.matricule,
            nom=assignation.nom,
        )
        for assignation in ordered_assignations
    ]
    course.autorisations.clear()
    course.assignation_utilisateur_ids = [
        assignation.utilisateur_id for assignation in ordered_assignations
    ]
    course.assignation_groupe_ids = []
    course.assigner_tous_utilisateurs = False
    course.assignation_exclue_ids = []
    primary = ordered_assignations[0] if ordered_assignations else None
    course.assignation_id = primary.utilisateur_id if primary else None
    course.assignation_matricule = primary.matricule if primary else None
    course.assignation_nom = primary.nom if primary else None


def _unpublish_associated_course_if_no_published_quizzes(
    db: Session,
    quiz: Quiz,
) -> None:
    course_id = quiz.cours_id or (quiz.settings or {}).get("courseId")
    if not course_id:
        return

    course = db.get(Course, str(course_id))
    if course is None:
        return

    if course.statut == "PUBLIE":
        _synchroniser_assignations_cours_quiz(db, course, quiz, include_quiz=False)

    has_published_quiz = any(
        str(other.cours_id or (other.settings or {}).get("courseId")) == str(course_id)
        for other in db.scalars(
            select(Quiz).where(Quiz.statut == "PUBLIE", Quiz.id != quiz.id)
        ).all()
    )
    if has_published_quiz:
        return

    if course.statut == "PUBLIE":
        course.statut = "VALIDE_N1"
        course.publie_le = None
        course.date_publication_prevue = None


def update_quiz_schedule(
    db: Session,
    quiz_id: str,
    manager_id: str,
    schedule: QuizPublicationScheduleUpdate,
    assignees: list[dict[str, str | None]],
    *,
    allow_override: bool = False,
) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None or (quiz.cree_par != manager_id and not allow_override):
        raise ValueError("Quiz introuvable ou vous n'en êtes pas le créateur.")

    publication_date = schedule.date_publication_prevue
    if publication_date is not None:
        publication_date = _utc(publication_date)
        if publication_date <= datetime.now(timezone.utc):
            raise ValueError("La publication programmée doit être dans le futur.")

    end_date_supplied = "date_fin_publication" in schedule.model_fields_set
    end_date = schedule.date_fin_publication
    if end_date_supplied and end_date is not None:
        end_date = _utc(end_date)
        if end_date <= datetime.now(timezone.utc):
            raise ValueError("La date de fin de publication doit être dans le futur.")
        if publication_date is not None and end_date <= publication_date:
            raise ValueError("La date de fin doit être postérieure au début de publication.")

    if quiz.statut == "PUBLIE":
        if publication_date is not None or not end_date_supplied:
            raise ValueError("Un quiz déjà publié ne peut pas être reprogrammé.")
        quiz.date_fin_publication = end_date
        db.commit()
        db.refresh(quiz)
        return quiz

    if quiz.statut == "BROUILLON" and (quiz.settings or {}).get("questionBank") is not True:
        quiz.statut = "VALIDE_N1"

    if publication_date is not None:
        if quiz.statut not in {"VALIDE_N1", "PLANIFIE"}:
            raise ValueError("Le quiz doit être validé avant de programmer sa publication.")
        if not assignees:
            raise ValueError("Assignez au moins un destinataire avant la publication.")
        quiz.statut = "PLANIFIE"
    elif quiz.statut == "PLANIFIE":
        quiz.statut = "VALIDE_N1"

    quiz.date_publication_prevue = publication_date
    if end_date_supplied:
        quiz.date_fin_publication = end_date
    settings = dict(quiz.settings or {})
    settings.update(
        assignedUserIds=schedule.assignedUserIds,
        assignedGroupIds=schedule.assignedGroupIds,
        allUsers=schedule.allUsers,
        excludedUserIds=schedule.excludedUserIds,
    )
    quiz.settings = settings
    quiz.assignations.clear()
    db.flush()
    quiz.assignations = [
        QuizAssignment(
            utilisateur_id=str(assignee["id"]),
            matricule=assignee.get("matricule"),
            nom=str(assignee.get("nom") or ""),
        )
        for assignee in assignees
    ]
    db.commit()
    db.refresh(quiz)
    return quiz


def publish_quiz_now(db: Session, quiz_id: str) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise ValueError("Quiz introuvable.")
    if quiz.statut == "BROUILLON" and (quiz.settings or {}).get("questionBank") is not True:
        quiz.statut = "VALIDE_N1"
    if quiz.statut not in {"VALIDE_N1", "PLANIFIE"}:
        raise ValueError("Le quiz doit être validé avant sa publication.")
    if not quiz.questions:
        raise ValueError("Un quiz doit contenir au moins une question.")
    if not quiz.assignations:
        raise ValueError("Assignez au moins un destinataire avant la publication.")

    _prepare_random_question_points(quiz)
    quiz.statut = "PUBLIE"
    published_at = datetime.now(timezone.utc)
    quiz.publie_le = published_at
    quiz.date_publication_prevue = None
    _demarrer_cycle_publication(db, quiz, published_at)
    _publish_associated_course(db, quiz, published_at)
    db.commit()
    db.refresh(quiz)
    return quiz


def unpublish_quiz(db: Session, quiz_id: str) -> Quiz:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise ValueError("Quiz introuvable.")
    if quiz.statut != "PUBLIE":
        raise ValueError("Seul un quiz publié peut être dépublié.")

    quiz.statut = "VALIDE_N1"
    quiz.publie_le = None
    quiz.date_publication_prevue = None
    quiz.date_fin_publication = None
    _terminer_cycle_publication(db, quiz, datetime.now(timezone.utc))
    db.flush()
    _unpublish_associated_course_if_no_published_quizzes(db, quiz)
    db.commit()
    db.refresh(quiz)
    return quiz


def publish_due_quizzes(db: Session, now: datetime | None = None) -> int:
    due_at = _utc(now or datetime.now(timezone.utc))
    quizzes = db.scalars(
        select(Quiz).where(
            Quiz.statut == "PLANIFIE",
            Quiz.date_publication_prevue.is_not(None),
            Quiz.date_publication_prevue <= due_at,
        )
    ).all()
    for quiz in quizzes:
        _prepare_random_question_points(quiz)
        published_at = _utc(quiz.date_publication_prevue)
        quiz.statut = "PUBLIE"
        quiz.publie_le = published_at
        quiz.date_publication_prevue = None
        _demarrer_cycle_publication(db, quiz, published_at)
        _publish_associated_course(db, quiz, published_at)
    db.commit()
    return len(quizzes)


def unpublish_expired_quizzes(db: Session, now: datetime | None = None) -> int:
    due_at = _utc(now or datetime.now(timezone.utc))
    quizzes = db.scalars(
        select(Quiz).where(
            Quiz.statut == "PUBLIE",
            Quiz.date_fin_publication.is_not(None),
            Quiz.date_fin_publication <= due_at,
        )
    ).all()
    for quiz in quizzes:
        unpublished_at = _utc(quiz.date_fin_publication)
        quiz.statut = "VALIDE_N1"
        quiz.publie_le = None
        quiz.date_publication_prevue = None
        quiz.date_fin_publication = None
        _terminer_cycle_publication(db, quiz, unpublished_at)
    db.flush()
    for quiz in quizzes:
        _unpublish_associated_course_if_no_published_quizzes(db, quiz)
    db.commit()
    return len(quizzes)

from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.entities import Course, CourseModule, Quiz, QuizAssignment, User
from app.schemas.cours import CourseScheduleUpdate


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def learner_has_course_access(course: Course, user: User) -> bool:
    if course.statut != "PUBLIE":
        return False
    if course.date_fin_acces is not None and _utc(course.date_fin_acces) < datetime.now(timezone.utc):
        return False
    if course.autorisations:
        return any(access.utilisateur_id == user.id for access in course.autorisations)
    if course.assignation_id or course.assignation_matricule or course.assignations:
        return course.assignation_id == user.id or bool(
            user.matricule
            and course.assignation_matricule == user.matricule
        ) or any(
            assignment.utilisateur_id == user.id
            or (user.matricule and assignment.matricule == user.matricule)
            for assignment in course.assignations
        )
    return False


def module_is_open(module: CourseModule, now: datetime | None = None) -> bool:
    return module.date_ouverture is None or _utc(module.date_ouverture) <= _utc(
        now or datetime.now(timezone.utc)
    )


def course_has_scheduled_modules_not_open(
    course: Course, now: datetime | None = None
) -> bool:
    return any(not module_is_open(module, now) for module in course.modules)


def update_course_schedule(
    db: Session,
    course_id: str,
    manager_id: str,
    schedule: CourseScheduleUpdate,
    *,
    allow_override: bool = False,
) -> Course:
    course = db.get(Course, course_id)
    if course is None or (
        not allow_override
        and
        course.cree_par != manager_id
        and course.administrateur_delegue_id != manager_id
    ):
        raise ValueError("Cours introuvable ou vous n’êtes pas autorisé à le planifier.")

    opening_dates: dict[str, datetime | None] = {}
    for module_schedule in schedule.modules:
        if module_schedule.id in opening_dates:
            raise ValueError("Un module ne peut apparaître qu'une seule fois dans le planning.")
        opening_dates[module_schedule.id] = module_schedule.date_ouverture

    modules = db.scalars(
        select(CourseModule).where(CourseModule.cours_id == course.id)
    ).all()
    modules_by_id = {module.id: module for module in modules}
    if set(opening_dates) != set(modules_by_id):
        raise ValueError("Le planning doit contenir exactement les modules du cours.")

    publication_date = schedule.date_publication_prevue
    if publication_date is not None:
        publication_date = _utc(publication_date)
        if publication_date <= datetime.now(timezone.utc):
            raise ValueError("La publication programmée doit être dans le futur.")
        if course.statut not in {"VALIDE_N1", "PLANIFIE"}:
            raise ValueError("Le cours doit être validé avant de programmer sa publication.")
        if any(
            date is not None and _utc(date) < publication_date
            for date in opening_dates.values()
        ):
            raise ValueError("Un module ne peut pas ouvrir avant la publication du cours.")
        course.date_publication_prevue = publication_date
        course.statut = "PLANIFIE"
    else:
        if course.statut == "PLANIFIE":
            course.statut = "VALIDE_N1"
        course.date_publication_prevue = None

    access_end = schedule.date_fin_acces
    if access_end is not None:
        access_end = _utc(access_end)
        if access_end <= datetime.now(timezone.utc):
            raise ValueError("La date de fin d’accès doit être dans le futur.")
        if publication_date is not None and access_end <= publication_date:
            raise ValueError("La date de fin d’accès doit être postérieure au début de publication.")
    course.date_fin_acces = access_end
    if course.statut == "PUBLIE" and publication_date is not None:
        raise ValueError("Un cours déjà publié ne peut pas être reprogrammé.")

    for module_id, date_ouverture in opening_dates.items():
        modules_by_id[module_id].date_ouverture = (
            _utc(date_ouverture) if date_ouverture is not None else None
        )

    course_assignments = [
        (assignment.utilisateur_id, assignment.matricule, assignment.nom)
        for assignment in course.assignations
    ]
    associated_quizzes = [
        quiz
        for quiz in db.scalars(select(Quiz).where(Quiz.cours_id == course.id)).all()
        if (quiz.settings or {}).get("questionBank") is not True
    ]
    for quiz in associated_quizzes:
        quiz.assignations.clear()
        db.flush()
        quiz.assignations = [
            QuizAssignment(
                utilisateur_id=utilisateur_id,
                matricule=matricule,
                nom=nom,
            )
            for utilisateur_id, matricule, nom in course_assignments
        ]
        settings = dict(quiz.settings or {})
        if access_end is None:
            settings.pop("availableUntil", None)
        else:
            settings["availableUntil"] = access_end.isoformat()
        quiz.settings = settings

    db.commit()
    db.refresh(course)
    return course


def publish_course_now(
    db: Session,
    course_id: str,
    manager_id: str,
    *,
    allow_override: bool = False,
) -> Course:
    course = db.get(Course, course_id)
    if course is None or (
        not allow_override
        and
        course.cree_par != manager_id
        and course.administrateur_delegue_id != manager_id
    ):
        raise ValueError("Cours introuvable ou vous n’êtes pas autorisé à le publier.")
    if course.statut not in {"VALIDE_N1", "PLANIFIE"}:
        raise ValueError("Le cours doit être validé avant sa publication.")

    course.statut = "PUBLIE"
    course.publie_le = datetime.now(timezone.utc)
    course.date_publication_prevue = None
    db.commit()
    db.refresh(course)
    return course


def publish_due_courses(db: Session, now: datetime | None = None) -> int:
    due_at = _utc(now or datetime.now(timezone.utc))
    execution_result = db.execute(
        update(Course)
        .where(
            Course.statut == "PLANIFIE",
            Course.date_publication_prevue.is_not(None),
            Course.date_publication_prevue <= due_at,
        )
        .values(
            statut="PUBLIE",
            publie_le=Course.date_publication_prevue,
        )
    )
    db.commit()
    return execution_result.rowcount or 0

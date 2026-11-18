from fastapi import APIRouter, Depends
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.dependencies import RoleChecker, get_roles
from app.models.entities import Course, CourseConsultation, Quiz, QuizAttempt, User
from app.routers.courses.dependencies import current_user

router = APIRouter(prefix="/api/admin", tags=["Admin"])
allow_admin = RoleChecker(["manager", "admin", "superadmin"])


@router.get("/data", dependencies=[Depends(allow_admin)])
def get_admin_data():
    return {"status": "success", "data": "Données confidentielles de l'espace Administration"}


@router.get("/dashboard/apprentissage", dependencies=[Depends(allow_admin)])
def get_learning_activity_dashboard(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> dict:
    course_query = select(Course).where(Course.statut == "PUBLIE")
    if "superadmin" not in roles:
        if "admin" in roles:
            course_query = course_query.where(
                or_(
                    Course.cree_par == user.id,
                    Course.administrateur_delegue_id == user.id,
                )
            )
        else:
            course_query = course_query.where(Course.cree_par == user.id)
    courses = db.scalars(course_query.order_by(Course.publie_le.desc(), Course.titre)).all()
    course_ids = [course.id for course in courses]

    quiz_query = select(Quiz).where(Quiz.statut == "PUBLIE")
    if "superadmin" not in roles:
        if "admin" in roles:
            owned_or_delegated_course_ids = select(Course.id).where(
                or_(
                    Course.cree_par == user.id,
                    Course.administrateur_delegue_id == user.id,
                )
            )
            quiz_query = quiz_query.where(
                or_(
                    Quiz.cree_par == user.id,
                    Quiz.cours_id.in_(owned_or_delegated_course_ids),
                )
            )
        else:
            quiz_query = quiz_query.where(Quiz.cree_par == user.id)
    quizzes = db.scalars(quiz_query.order_by(Quiz.titre)).all()
    quiz_ids = [quiz.id for quiz in quizzes]

    consultations = {}
    if course_ids:
        consultations = dict(
            db.execute(
                select(
                    CourseConsultation.cours_id,
                    func.count(func.distinct(CourseConsultation.utilisateur_id)),
                )
                .where(CourseConsultation.cours_id.in_(course_ids))
                .group_by(CourseConsultation.cours_id)
            ).all()
        )

    quiz_participants = {}
    quiz_attempts = {}
    if quiz_ids:
        quiz_participants = dict(
            db.execute(
                select(
                    QuizAttempt.quiz_id,
                    func.count(func.distinct(QuizAttempt.utilisateur_id)),
                )
                .where(QuizAttempt.quiz_id.in_(quiz_ids))
                .group_by(QuizAttempt.quiz_id)
            ).all()
        )
        quiz_attempts = dict(
            db.execute(
                select(QuizAttempt.quiz_id, func.count(QuizAttempt.id))
                .where(QuizAttempt.quiz_id.in_(quiz_ids))
                .group_by(QuizAttempt.quiz_id)
            ).all()
        )

    course_quiz_participants = {}
    if course_ids and quiz_ids:
        course_quiz_participants = dict(
            db.execute(
                select(
                    Quiz.cours_id,
                    func.count(func.distinct(QuizAttempt.utilisateur_id)),
                )
                .join(QuizAttempt, QuizAttempt.quiz_id == Quiz.id)
                .where(
                    Quiz.cours_id.in_(course_ids),
                    Quiz.id.in_(quiz_ids),
                    Quiz.statut == "PUBLIE",
                )
                .group_by(Quiz.cours_id)
            ).all()
        )

    quiz_titles = {course.id: course.titre for course in courses}
    course_rows = [
        {
            "id": course.id,
            "titre": course.titre,
            "publie_le": course.publie_le,
            "apprenants_ayant_consulte": int(consultations.get(course.id, 0)),
            "quiz_publies": sum(1 for quiz in quizzes if quiz.cours_id == course.id),
            "apprenants_ayant_soumis_un_quiz": int(
                course_quiz_participants.get(course.id, 0)
            ),
        }
        for course in courses
    ]
    quiz_rows = [
        {
            "id": quiz.id,
            "titre": quiz.titre,
            "cours_id": quiz.cours_id,
            "cours_titre": quiz_titles.get(quiz.cours_id),
            "apprenants_ayant_soumis": int(quiz_participants.get(quiz.id, 0)),
            "tentatives_soumises": int(quiz_attempts.get(quiz.id, 0)),
        }
        for quiz in quizzes
    ]
    return {
        "cours_publies": len(courses),
        "consultations_apprenants": sum(
            row["apprenants_ayant_consulte"] for row in course_rows
        ),
        "quiz_publies": len(quizzes),
        "participants_quiz": sum(
            row["apprenants_ayant_soumis"] for row in quiz_rows
        ),
        "cours": course_rows,
        "quiz": quiz_rows,
    }

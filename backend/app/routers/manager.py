from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao
from app.dependencies import RoleChecker, get_roles
from app.models.entities import (
    Course,
    CourseConsultation,
    LigneProduction,
    Processus,
    Quiz,
    QuizAttempt,
    User,
    UserRoleAssignment,
)
from app.routers.courses.dependencies import current_user
from app.schemas.user_access import UserRoleAssignmentUpdate
from app.services.courses.course_service import CourseService
from app.services.integrations.gpao_groups import (
    GpaoGroupsConfigurationError,
    is_active_gpao_operator,
    list_assignable_users,
)
from app.services.identity.user_access_service import (
    manager_scope_requires_line,
    manager_scopes,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])
allow_admin = RoleChecker(["manager", "admin", "superadmin"])
allow_user_administration = RoleChecker(["admin", "superadmin"])


def _role_assignment_view(
    db: Session,
    operator: dict[str, str | None],
    assignments: list[UserRoleAssignment],
) -> dict:
    scopes = []
    reclamation_processes = []
    for assignment in assignments:
        process = db.get(Processus, assignment.processus_id)
        if assignment.role_code == "reclamation_responsable":
            if process is not None:
                reclamation_processes.append(
                    {
                        "processus_id": process.source_gpao_id,
                        "processus_label": process.libelle,
                    }
                )
            continue
        if assignment.role_code != "manager":
            continue
        line = db.get(LigneProduction, assignment.ligne_id) if assignment.ligne_id else None
        scopes.append(
            {
                "processus_id": process.source_gpao_id if process else "",
                "processus_label": process.libelle if process else "",
                "ligne_id": line.source_gpao_id if line else None,
                "ligne_label": line.libelle if line else None,
            }
        )
    return {
        "id": str(operator["id"]),
        "matricule": str(operator["matricule"]),
        "nom": operator.get("nom") or "",
        "roles": sorted({assignment.role_code for assignment in assignments}),
        "manager_scopes": scopes,
        "reclamation_processes": reclamation_processes,
    }


@router.get("/manager-scopes", dependencies=[Depends(allow_admin)])
def get_current_manager_scopes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
) -> list[dict[str, str | None]]:
    if not user.matricule:
        return []

    scopes = []
    for assignment in manager_scopes(db, user.matricule):
        process = db.get(Processus, assignment.processus_id)
        line = (
            db.get(LigneProduction, assignment.ligne_id)
            if assignment.ligne_id
            else None
        )
        if process is None or (assignment.ligne_id and line is None):
            continue
        scopes.append(
            {
                "processus_id": process.source_gpao_id,
                "processus_label": process.libelle,
                "ligne_id": line.source_gpao_id if line else None,
                "ligne_label": line.libelle if line else None,
            }
        )
    return scopes


@router.get("/export/contenus", dependencies=[Depends(allow_user_administration)])
def export_content_summary(db: Session = Depends(obtenir_session)) -> list[dict]:
    courses = db.scalars(select(Course).order_by(Course.titre, Course.id)).all()
    quizzes = db.scalars(select(Quiz).order_by(Quiz.titre, Quiz.id)).all()
    users = {user.id: user for user in db.scalars(select(User)).all()}
    processes = {
        process.id: process.libelle
        for process in db.scalars(select(Processus)).all()
    }

    attempts_by_quiz: dict[str, dict[str, list[QuizAttempt]]] = {}
    attempts = db.scalars(
        select(QuizAttempt).order_by(QuizAttempt.soumise_le)
    ).all()
    for attempt in attempts:
        attempts_by_quiz.setdefault(attempt.quiz_id, {}).setdefault(
            attempt.utilisateur_id, []
        ).append(attempt)

    courses_by_id = {course.id: course for course in courses}
    quizzes_by_course: dict[str, list[Quiz]] = {}
    rows = []

    def author_name(user_id: str) -> str:
        author = users.get(user_id)
        if author is None:
            return ""
        return " ".join(part for part in (author.prenom, author.nom) if part).strip()

    def quiz_row(quiz: Quiz, course: Course | None) -> dict:
        settings = quiz.settings or {}
        learner_grades = []
        grading_method = settings.get("gradingMethod", "HIGHEST")
        for learner_attempts in attempts_by_quiz.get(quiz.id, {}).values():
            if grading_method == "AVERAGE":
                grade = sum(float(item.note_sur_20) for item in learner_attempts) / len(
                    learner_attempts
                )
            elif grading_method == "FIRST":
                grade = float(
                    min(learner_attempts, key=lambda item: item.soumise_le).note_sur_20
                )
            elif grading_method == "LAST":
                grade = float(
                    max(learner_attempts, key=lambda item: item.soumise_le).note_sur_20
                )
            else:
                grade = float(
                    max(
                        learner_attempts,
                        key=lambda item: (float(item.note_sur_20), item.soumise_le),
                    ).note_sur_20
                )
            learner_grades.append(grade)

        return {
            "course_name": course.titre if course else "",
            "quiz_name": quiz.titre,
            "process": processes.get(course.processus_id, "") if course else "",
            "created_at": quiz.cree_le.isoformat() if quiz.cree_le else "",
            "author": author_name(quiz.cree_par),
            "question_count": len(quiz.questions or []),
            "learner_count": len(learner_grades),
            "max_grade": settings.get("maxScore", 20),
            "min_grade": round(min(learner_grades), 2) if learner_grades else "",
            "average_grade": round(sum(learner_grades) / len(learner_grades), 2)
            if learner_grades
            else "",
            "max_learner_grade": round(max(learner_grades), 2)
            if learner_grades
            else "",
        }

    for quiz in quizzes:
        if (quiz.settings or {}).get("questionBank") is True:
            continue
        course = courses_by_id.get(quiz.cours_id) if quiz.cours_id else None
        if course:
            quizzes_by_course.setdefault(course.id, []).append(quiz)
        rows.append(quiz_row(quiz, course))

    for course in courses:
        if quizzes_by_course.get(course.id):
            continue
        rows.append(
            {
                "course_name": course.titre,
                "quiz_name": "",
                "process": processes.get(course.processus_id, ""),
                "created_at": course.cree_le.isoformat() if course.cree_le else "",
                "author": author_name(course.cree_par),
                "question_count": "",
                "learner_count": "",
                "max_grade": "",
                "min_grade": "",
                "average_grade": "",
                "max_learner_grade": "",
            }
        )

    return rows


@router.get("/users", dependencies=[Depends(allow_user_administration)])
def list_gpao_user_access(
    recherche: str = Query("", max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(obtenir_session),
    gpao: Session = Depends(obtenir_session_gpao),
) -> list[dict]:
    try:
        operators = list_assignable_users(gpao, recherche.strip(), skip, limit)
    except GpaoGroupsConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    matricules = [str(operator["matricule"]) for operator in operators]
    assignments = (
        db.scalars(
            select(UserRoleAssignment).where(
                UserRoleAssignment.matricule.in_(matricules)
            )
        ).all()
        if matricules
        else []
    )
    assignments_by_matricule: dict[str, list[UserRoleAssignment]] = {}
    for assignment in assignments:
        assignments_by_matricule.setdefault(assignment.matricule, []).append(assignment)
    return [
        _role_assignment_view(
            db,
            operator,
            assignments_by_matricule.get(str(operator["matricule"]), []),
        )
        for operator in operators
    ]


@router.put(
    "/users/{matricule}/access",
    dependencies=[Depends(allow_user_administration)],
)
def update_gpao_user_access(
    matricule: str,
    assignment: UserRoleAssignmentUpdate,
    db: Session = Depends(obtenir_session),
    gpao: Session = Depends(obtenir_session_gpao),
    administrator: User = Depends(current_user),
) -> dict:
    normalized_matricule = matricule.strip()
    try:
        if not is_active_gpao_operator(gpao, normalized_matricule):
            raise HTTPException(
                status_code=404, detail="Aucun opérateur GPAO actif ne correspond à ce matricule."
            )
    except (GpaoGroupsConfigurationError, SQLAlchemyError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    roles = set(assignment.roles)
    if "manager" in roles and not assignment.manager_scopes:
        raise HTTPException(
            status_code=422,
            detail="Un périmètre PLPF est requis pour attribuer le rôle manager.",
        )
    if "manager" not in roles and assignment.manager_scopes:
        raise HTTPException(
            status_code=422,
            detail="Les périmètres PLPF ne s’appliquent qu’au rôle manager.",
        )

    scopes: list[tuple[str, str | None]] = []
    reclamation_processes: list[str] = []
    try:
        for requested_scope in assignment.manager_scopes:
            process = CourseService._resolve_reference(
                db,
                gpao,
                Processus,
                "processus",
                requested_scope.processus_id,
            )
            if process is None:
                raise ValueError("Le processus PLPF est obligatoire.")
            line = (
                CourseService._resolve_reference(
                    db,
                    gpao,
                    LigneProduction,
                    "ligne",
                    requested_scope.ligne_id,
                    process,
                )
                if requested_scope.ligne_id
                else None
            )
            if manager_scope_requires_line(process) and line is None:
                raise ValueError(
                    "Une ligne est obligatoire pour les périmètres Production et Administration."
                )
            scopes.append((process.id, line.id if line else None))
        for requested_process in assignment.reclamation_processes:
            process = CourseService._resolve_reference(
                db,
                gpao,
                Processus,
                "processus",
                requested_process.processus_id,
            )
            if process is None or not process.actif:
                raise ValueError("Le processus de réclamation est introuvable ou inactif.")
            reclamation_processes.append(process.id)
    except ValueError as error:
        db.rollback()
        raise HTTPException(status_code=422, detail=str(error)) from error

    scopes = list(dict.fromkeys(scopes))
    reclamation_processes = list(dict.fromkeys(reclamation_processes))
    roles = set(assignment.roles)
    if ("reclamation_responsable" in roles) != bool(reclamation_processes):
        raise HTTPException(
            status_code=422,
            detail="Le rôle de responsable de réclamation exige au moins un processus attribué.",
        )
    db.execute(
        delete(UserRoleAssignment).where(
            UserRoleAssignment.matricule == normalized_matricule
        )
    )
    if "admin" in roles:
        db.add(
            UserRoleAssignment(
                matricule=normalized_matricule,
                role_code="admin",
                affecte_par_id=administrator.id,
            )
        )
    db.add_all(
        UserRoleAssignment(
            matricule=normalized_matricule,
            role_code="manager",
            processus_id=processus_id,
            ligne_id=ligne_id,
            affecte_par_id=administrator.id,
        )
        for processus_id, ligne_id in scopes
    )
    db.add_all(
        UserRoleAssignment(
            matricule=normalized_matricule,
            role_code="reclamation_responsable",
            processus_id=processus_id,
            affecte_par_id=administrator.id,
        )
        for processus_id in reclamation_processes
    )
    db.commit()
    operators = [
        operator
        for operator in list_assignable_users(gpao, normalized_matricule, 0, 100)
        if str(operator["matricule"]) == normalized_matricule
    ]
    if not operators:
        raise HTTPException(
            status_code=404, detail="L’opérateur GPAO n’est plus disponible."
        )
    saved_assignments = db.scalars(
        select(UserRoleAssignment).where(
            UserRoleAssignment.matricule == normalized_matricule
        )
    ).all()
    return _role_assignment_view(db, operators[0], saved_assignments)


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

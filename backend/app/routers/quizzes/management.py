from __future__ import annotations

import re

import unicodedata

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from sqlalchemy import or_, select

from sqlalchemy.orm import Session

from app.core.base import obtenir_session

from app.core.gpao import obtenir_session_gpao_optionnelle

from app.core.reference import obtenir_session_reference_optionnelle

from app.dependencies import RoleChecker, decode_access_token, get_roles

from app.config import settings

from app.models.entities import Course, CourseModule, Quiz, QuizAssignment, User

from app.routers.courses.dependencies import current_user

from app.routers.courses.cours import require_course_editor, verifier_course_editor

from app.schemas.entities import QuizPublicationScheduleUpdate, QuizRead

from app.services.assessments.quiz.publication import publish_quiz_now, unpublish_quiz, update_quiz_schedule

from app.services.identity.user_access_service import manager_course_filter

from .dependencies import allow_assessment_reader, allow_manager

from app.services.assessments.quiz.representation import _read_quiz

from app.services.assessments.quiz.validation import (_canonical_request, _create_quiz, _resolve_quiz_assignments, _user_id, _validate_module, _validate_quiz_settings, _verifier_editeur_quiz)



router = APIRouter()


def _nom_quiz_du_cours(titre_cours: str) -> str:
    return re.sub(
        r"_+",
        "_",
        "".join(character if character.isalnum() else "_" for character in titre_cours.strip()),
    ).strip("_") or "cours"


def _titre_quiz_suivant(titre_cours: str, quizzes: list[Quiz]) -> str:
    nom_cours = _nom_quiz_du_cours(titre_cours)
    ancien_nom_cours = re.sub(
        r"[^a-z0-9]+",
        "-",
        unicodedata.normalize("NFKD", titre_cours)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower(),
    ).strip("-")
    prefixes = (
        f"QCM_{nom_cours}_",
        f"qcm-{ancien_nom_cours}-",
        f"quiz-{ancien_nom_cours}-",
    )
    numeros_existants = []
    for quiz in quizzes:
        titre = quiz.titre.casefold()
        for prefixe in prefixes:
            if titre.startswith(prefixe.casefold()):
                suffixe = quiz.titre[len(prefixe):]
                if re.fullmatch(r"[0-9]+", suffixe):
                    numeros_existants.append(int(suffixe))
                break
    numero = max([len(quizzes), *numeros_existants]) + 1
    longueur_cours = 255 - len("QCM_") - len(str(numero)) - 1
    nom_cours = nom_cours[:longueur_cours].rstrip("_") or "cours"
    return f"QCM_{nom_cours}_{numero}"


def _est_banque_questions(quiz: Quiz, titre_cours: str) -> bool:
    if (quiz.settings or {}).get("questionBank") is True:
        return True
    if quiz.module_id is not None:
        return False
    ancien_nom_cours = re.sub(
        r"[^a-z0-9]+",
        "-",
        unicodedata.normalize("NFKD", titre_cours)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower(),
    ).strip("-")
    titre = quiz.titre.strip().casefold()
    return titre.startswith("banque ·") or titre in {
        f"QCM_{_nom_quiz_du_cours(titre_cours)}".casefold(),
        f"qcm-{ancien_nom_cours}-".rstrip("-").casefold(),
        f"quiz-{ancien_nom_cours}-".rstrip("-").casefold(),
    }


@router.get("/", dependencies=[Depends(allow_assessment_reader)])
def list_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[QuizRead]:
    statement = select(Quiz)
    if "admin" not in roles and "superadmin" not in roles:
        statement = statement.where(
            or_(
                Quiz.cours_id.in_(
                    select(Course.id).where(
                        manager_course_filter(db, user.matricule)
                    )
                ),
                (Quiz.cours_id.is_(None)) & (Quiz.cree_par == user.id),
            )
        )
    return [
        _read_quiz(quiz, reveal_answers=True)
        for quiz in db.scalars(statement.order_by(Quiz.cree_le.desc())).all()
    ]

@router.get("/mes", dependencies=[Depends(allow_manager)])
def list_my_quizzes(
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> list[QuizRead]:
    statement = select(Quiz)
    if "admin" not in roles and "superadmin" not in roles:
        statement = statement.where(
            or_(
                Quiz.cours_id.in_(
                    select(Course.id).where(
                        manager_course_filter(db, user.matricule)
                    )
                ),
                (Quiz.cours_id.is_(None)) & (Quiz.cree_par == user.id),
            )
        )
    quizzes = db.scalars(statement.order_by(Quiz.cree_le.desc())).all()
    return [_read_quiz(quiz, reveal_answers=True) for quiz in quizzes]

@router.post("/", status_code=status.HTTP_201_CREATED, dependencies=[Depends(allow_manager)])
def create_quiz(
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    settings, questions = _canonical_request(payload)
    course_id = settings.get("courseId")
    course = db.get(Course, course_id) if course_id else None
    if course_id and course is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    if course_id:
        verifier_course_editor(course_id, db, user, roles)
    _validate_module(db, course_id, settings.get("moduleId"))
    quiz = _create_quiz(settings, questions, _user_id(token, db))
    quiz.assignations = [
        QuizAssignment(
            utilisateur_id=str(assignee["id"]),
            matricule=assignee.get("matricule"),
            nom=str(assignee.get("nom") or ""),
        )
        for assignee in _resolve_quiz_assignments(settings, gpao, reference)
    ]
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)

@router.post(
    "/{quiz_id}/dupliquer-vers/{course_id}",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(allow_manager), Depends(require_course_editor)],
)
def duplicate_quiz_to_course(
    quiz_id: str,
    course_id: str,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    source_quiz = db.get(Quiz, quiz_id)
    if source_quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(source_quiz, db, user, roles)
    if (source_quiz.settings or {}).get("questionBank") is True:
        raise HTTPException(status_code=422, detail="Une banque de questions ne peut pas être dupliquée comme quiz.")
    if not source_quiz.cours_id:
        raise HTTPException(status_code=422, detail="Le quiz doit être associé à un cours pour être dupliqué.")

    source_course = db.get(Course, source_quiz.cours_id)
    target_course = db.get(Course, course_id)
    if source_course is None or target_course is None:
        raise HTTPException(status_code=404, detail="Cours source ou cible introuvable.")
    perimeter = ("processus_id", "ligne_id", "plan_id", "fonction_id")
    if any(getattr(source_course, field) != getattr(target_course, field) for field in perimeter):
        raise HTTPException(
            status_code=422,
            detail="Le cours cible doit avoir le même processus, la même ligne, le même plan et la même fonction.",
        )
    if target_course.statut == "ARCHIVE":
        raise HTTPException(status_code=409, detail="Un cours archivé ne peut pas recevoir de quiz.")

    settings = dict(source_quiz.settings or {})
    source_module = db.get(CourseModule, source_quiz.module_id) if source_quiz.module_id else None
    target_module_id = None
    if source_module is not None:
        target_modules = db.scalars(
            select(CourseModule).where(CourseModule.cours_id == target_course.id)
        ).all()
        matching_module = next(
            (
                module
                for module in target_modules
                if module.titre.strip().casefold() == source_module.titre.strip().casefold()
            ),
            None,
        )
        target_module_id = matching_module.id if matching_module else None

    quizzes_for_target = db.scalars(
        select(Quiz).where(Quiz.cours_id == target_course.id)
    ).all()
    target_quizzes = [
        target_quiz for target_quiz in quizzes_for_target
        if not _est_banque_questions(target_quiz, target_course.titre)
    ]
    target_banks = [
        target_quiz for target_quiz in quizzes_for_target
        if _est_banque_questions(target_quiz, target_course.titre)
    ]
    settings["title"] = _titre_quiz_suivant(target_course.titre, target_quizzes)
    settings["courseId"] = target_course.id
    settings["moduleId"] = target_module_id or ""
    settings["assignedUserIds"] = []
    settings["assignedGroupIds"] = []
    settings["allUsers"] = False
    settings["excludedUserIds"] = []
    settings.pop("attemptsUsed", None)
    settings.pop("lastAttempt", None)
    settings["availableFrom"] = ""
    settings["availableUntil"] = ""
    questions = [dict(question) for question in source_quiz.questions]
    _validate_module(db, target_course.id, target_module_id)
    _validate_quiz_settings(settings, questions)
    quiz = _create_quiz(settings, questions, _user_id(token, db))
    db.add(quiz)
    if questions and not any(bank.questions for bank in target_banks):
        empty_bank = next((bank for bank in target_banks if not bank.questions), None)
        if empty_bank is None:
            bank_settings = dict(settings)
            bank_settings["title"] = f"QCM_{_nom_quiz_du_cours(target_course.titre)}"[:255]
            bank_settings["questionBank"] = True
            bank_settings["moduleId"] = ""
            bank = _create_quiz(
                bank_settings,
                [dict(question) for question in questions],
                _user_id(token, db),
            )
            db.add(bank)
        else:
            bank_settings = dict(empty_bank.settings or {})
            bank_settings.update(
                {
                    "title": empty_bank.titre or f"QCM_{_nom_quiz_du_cours(target_course.titre)}",
                    "courseId": target_course.id,
                    "moduleId": "",
                    "questionBank": True,
                }
            )
            empty_bank.titre = str(bank_settings["title"])[:255]
            empty_bank.settings = bank_settings
            empty_bank.questions = [dict(question) for question in questions]
            empty_bank.statut = "BROUILLON"
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)

@router.put("/{quiz_id}", dependencies=[Depends(allow_manager)])
def update_quiz(
    quiz_id: str,
    payload: dict[str, Any],
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    if quiz.statut not in {"BROUILLON", "VALIDE_N1", "PLANIFIE"}:
        raise HTTPException(
            status_code=409,
            detail="Seuls les brouillons, quiz validés ou planifiés peuvent être modifiés.",
        )
    settings, questions = _canonical_request(payload, allow_empty_questions=True)
    course_id = settings.get("courseId")
    course = db.get(Course, course_id) if course_id else None
    if course_id and course is None:
        raise HTTPException(status_code=422, detail="Le cours associé est introuvable.")
    if course_id:
        verifier_course_editor(course_id, db, user, roles)
    elif "admin" not in roles and "superadmin" not in roles and quiz.cree_par != user.id:
        raise HTTPException(
            status_code=403,
            detail="Un QCM sans cours ne peut être modifié que par son créateur.",
        )
    _validate_module(db, course_id, settings.get("moduleId"))
    assignees = _resolve_quiz_assignments(settings, gpao, reference)
    quiz.titre = str(settings["title"]).strip()
    quiz.description = str(settings.get("description") or "")
    # GED IDs are not SQL document IDs; keep the source in settings, as on creation.
    quiz.document_id = None
    quiz.cours_id = settings.get("courseId") or None
    quiz.module_id = settings.get("moduleId") or None
    quiz.niveau = str(settings.get("difficulty") or "INTERMEDIAIRE")
    quiz.langue = str(settings.get("language") or "fr")
    quiz.duree_minutes = settings.get("durationMinutes")
    if quiz.statut == "PLANIFIE":
        quiz.statut = "VALIDE_N1"
        quiz.date_publication_prevue = None
    quiz.settings = settings
    quiz.questions = questions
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
    return _read_quiz(quiz, reveal_answers=True)

@router.delete("/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(allow_manager)])
def delete_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> None:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    if quiz.statut not in {"BROUILLON", "VALIDE_N1", "PLANIFIE"}:
        raise HTTPException(
            status_code=409,
            detail="Seuls les brouillons, quiz validés ou planifiés peuvent être supprimés.",
        )
    db.delete(quiz)
    db.commit()

@router.post("/{quiz_id}/publier", dependencies=[Depends(allow_manager)])
def publish_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    try:
        quiz = publish_quiz_now(db, quiz_id)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)

@router.post("/{quiz_id}/depublier", dependencies=[Depends(allow_manager)])
def unpublish_quiz_route(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    try:
        quiz = unpublish_quiz(db, quiz_id)
    except ValueError as error:
        if db.get(Quiz, quiz_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)

@router.put("/{quiz_id}/planification", dependencies=[Depends(allow_manager)])
def update_quiz_publication_schedule(
    quiz_id: str,
    schedule: QuizPublicationScheduleUpdate,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    reference: Session | None = Depends(obtenir_session_reference_optionnelle),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    allow_override = bool({"manager", "admin", "superadmin"} & set(roles))
    is_published = quiz is not None and quiz.statut == "PUBLIE"
    audience = {
        "assignedUserIds": schedule.assignedUserIds,
        "assignedGroupIds": schedule.assignedGroupIds,
        "allUsers": schedule.allUsers,
        "excludedUserIds": schedule.excludedUserIds,
    }
    assignees = (
        []
        if is_published
        else _resolve_quiz_assignments(audience, gpao, reference)
    )
    if schedule.date_publication_prevue is not None and not assignees and not is_published:
        raise HTTPException(
            status_code=422,
            detail="Assignez au moins un destinataire avant la publication.",
        )
    try:
        quiz = update_quiz_schedule(
            db,
            quiz_id,
            user.id,
            schedule,
            assignees,
            allow_override=allow_override,
        )
    except ValueError as error:
        if db.get(Quiz, quiz_id) is None:
            raise HTTPException(status_code=404, detail=str(error)) from error
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _read_quiz(quiz, reveal_answers=True)

@router.post("/{quiz_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
def submit_quiz_for_validation(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
    user: User = Depends(current_user),
    roles: list[str] = Depends(get_roles),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    _verifier_editeur_quiz(quiz, db, user, roles)
    if quiz.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être soumis à validation.")
    if not quiz.questions:
        raise HTTPException(status_code=400, detail="Un quiz doit contenir au moins une question.")
    quiz.statut = "SOUMIS_N1"
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)

@router.post("/{quiz_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
def validate_quiz(
    quiz_id: str,
    db: Session = Depends(obtenir_session),
) -> QuizRead:
    quiz = db.get(Quiz, quiz_id)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")
    if quiz.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce quiz n’est pas en attente de validation.")
    if not quiz.questions:
        raise HTTPException(status_code=400, detail="Un quiz doit contenir au moins une question.")
    quiz.statut = "VALIDE_N1"
    db.commit()
    db.refresh(quiz)
    return _read_quiz(quiz, reveal_answers=True)

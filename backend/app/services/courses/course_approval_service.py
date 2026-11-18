from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Course,
    CourseAccess,
    CourseDocument,
    CourseValidation,
    Document,
    Lesson,
    Notification,
    Role,
    User,
    UserRole,
)
from app.schemas.entities import CourseCreate, CourseSubmissionCreate
from app.services.courses.course_service import CourseService
from app.services.integrations.ged_catalog import snapshot_course_documents

VALIDATOR_ROLE_CODES = {"chef", "chef_hierarchique", "validateur"}
EDITABLE_COURSE_STATUSES = {"BROUILLON", "REJETE_N1", "MODIFICATION_DEMANDEE"}


def is_validator(db: Session, user: User) -> bool:
    return db.scalar(
        select(Role.id)
        .join(UserRole, UserRole.role_id == Role.id)
        .where(
            UserRole.user_id == user.id,
            func.lower(Role.code).in_(VALIDATOR_ROLE_CODES),
        )
        .limit(1)
    ) is not None


def authenticated_user(db: Session, payload: dict) -> User:
    subject = payload.get("sub")
    username = payload.get("preferred_username")
    user = None
    if subject:
        user = db.scalar(select(User).where(User.keycloak_subject == str(subject)))
        if user is None:
            user = db.get(User, str(subject))
    if user is None and username:
        user = db.scalar(select(User).where(User.matricule == str(username)))
        if user is None:
            user = db.get(User, str(username))
    if user is None or not user.actif:
        raise ValueError("Le compte utilisateur associé à la session est introuvable ou inactif.")
    return user


def validator_by_matricule(db: Session, matricule: str, manager: User | None = None) -> User:
    matches = db.scalars(
        select(User).where(User.matricule == matricule.strip()).limit(2)
    ).all()
    if not matches:
        raise ValueError("Aucun utilisateur ne correspond à ce matricule.")
    if len(matches) > 1:
        raise ValueError("Ce matricule est associé à plusieurs comptes; contactez l'administrateur.")
    validator = matches[0]
    if not validator.actif:
        raise ValueError("Le compte du validateur est inactif.")
    if manager and validator.id == manager.id:
        raise ValueError("Vous ne pouvez pas vous désigner comme validateur.")

    if not is_validator(db, validator):
        raise ValueError("Cet utilisateur ne possède pas le rôle Chef hiérarchique / Validateur.")
    return validator


def _course_content_snapshot(db: Session, course: Course, documents: list[dict]) -> dict:
    lessons = db.scalars(
        select(Lesson).where(Lesson.cours_id == course.id).order_by(Lesson.ordre)
    ).all()
    return {
        "titre": course.titre,
        "description": course.description,
        "objectifs": course.objectifs,
        "public_cible": course.public_cible,
        "niveau": course.niveau,
        "ton": course.ton,
        "sections": [
            {
                "id": lesson.id,
                "titre": lesson.titre,
                "ordre": lesson.ordre,
                "contenu_texte": lesson.contenu_texte,
                "duree_estimee": lesson.duree_estimee,
            }
            for lesson in lessons
        ],
        "documents": documents,
    }


def _course_review_payload(db: Session, course: Course, submission: CourseValidation) -> dict:
    creator = db.get(User, course.cree_par)
    lessons = db.scalars(
        select(Lesson).where(Lesson.cours_id == course.id).order_by(Lesson.ordre)
    ).all()
    documents = db.execute(
        select(Document.id, Document.titre, Document.description)
        .join(CourseDocument, CourseDocument.document_id == Document.id)
        .where(CourseDocument.cours_id == course.id)
    ).all()
    return {
        "id": course.id,
        "titre": course.titre,
        "description": course.description,
        "objectifs": course.objectifs,
        "public_cible": course.public_cible,
        "niveau": course.niveau,
        "ton": course.ton,
        "statut": course.statut,
        "cree_par": course.cree_par,
        "createur": {
            "id": creator.id,
            "nom": creator.nom,
            "prenom": creator.prenom,
            "matricule": creator.matricule,
        } if creator else None,
        "date_soumission": submission.date_action,
        "matricule_validateur": submission.matricule_validateur,
        "contenu_snapshot": submission.contenu_snapshot,
        "lecons": [
            {
                "id": lesson.id,
                "titre": lesson.titre,
                "ordre": lesson.ordre,
                "contenu_texte": lesson.contenu_texte,
                "duree_estimee": lesson.duree_estimee,
            }
            for lesson in lessons
        ],
        "documents": [
            *[
                {"id": row.id, "titre": row.titre, "description": row.description}
                for row in documents
            ],
            *(submission.documents_associes or []),
        ],
    }


def submit_course(
    db: Session,
    course_id: str,
    manager: User,
    matricule_validateur: str,
    document_ids: list[str] | None = None,
    *,
    allow_override: bool = False,
) -> Course:
    course = db.get(Course, course_id)
    if course is None or (
        not allow_override
        and
        course.cree_par != manager.id
        and course.administrateur_delegue_id != manager.id
    ):
        raise ValueError("Cours introuvable ou vous n’êtes pas autorisé à le soumettre.")
    if course.statut not in EDITABLE_COURSE_STATUSES:
        raise ValueError("Ce cours ne peut pas être soumis dans son état actuel.")

    validator = validator_by_matricule(db, matricule_validateur, manager)
    previous_event = db.scalar(
        select(CourseValidation)
        .where(CourseValidation.cours_id == course.id)
        .order_by(CourseValidation.date_action.desc(), CourseValidation.id.desc())
        .limit(1)
    )
    documents = (
        snapshot_course_documents(document_ids)
        if document_ids is not None
        else previous_event.documents_associes if previous_event else []
    )
    course.statut = "SOUMIS_N1"
    contenu_snapshot = _course_content_snapshot(db, course, documents)
    db.add(
        CourseValidation(
            cours_id=course.id,
            niveau=1,
            statut="SOUMIS_N1",
            valide_par=validator.id,
            matricule_validateur=validator.matricule,
            documents_associes=documents,
            contenu_snapshot=contenu_snapshot,
            date_action=datetime.now(timezone.utc),
        )
    )
    db.add(
        Notification(
            utilisateur_id=validator.id,
            type="VALIDATION_COURS",
            message="Un nouveau cours nécessite votre validation.",
        )
    )
    db.commit()
    db.refresh(course)
    return course


def create_and_submit_course(
    db: Session, submission: CourseSubmissionCreate, manager: User
) -> Course:
    submission.cree_par = manager.id
    _, processus_id, ligne_id, plan_id, fonction_id = CourseService._validate_course_references(
        db,
        CourseCreate(
            processus_id=submission.processus_id,
            ligne_id=submission.ligne_id,
            plan_id=submission.plan_id,
            fonction_id=submission.fonction_id,
            titre=submission.titre,
            cree_par=manager.id,
        ),
    )
    validator = validator_by_matricule(db, submission.matricule_validateur, manager)
    documents = snapshot_course_documents(submission.document_ids)
    authorized_users: list[User] = []
    for matricule in submission.matricules_autorises:
        matches = db.scalars(
            select(User).where(User.matricule == matricule).limit(2)
        ).all()
        if not matches:
            raise ValueError(f"Aucun utilisateur ne correspond au matricule {matricule}.")
        if len(matches) > 1:
            raise ValueError(f"Le matricule {matricule} est associé à plusieurs comptes.")
        if not matches[0].actif:
            raise ValueError(f"Le compte associé au matricule {matricule} est inactif.")
        authorized_users.append(matches[0])

    course = Course(
        titre=submission.titre,
        description=submission.description,
        objectifs=submission.objectifs,
        public_cible=submission.public_cible,
        niveau=submission.niveau,
        ton=submission.ton,
        processus_id=processus_id,
        ligne_id=ligne_id,
        plan_id=plan_id,
        fonction_id=fonction_id,
        statut="SOUMIS_N1",
        cree_par=manager.id,
    )
    db.add(course)
    db.flush()
    db.add_all(
        CourseAccess(cours_id=course.id, utilisateur_id=user.id)
        for user in authorized_users
    )
    db.add_all(
        Lesson(
            cours_id=course.id,
            titre=lesson.titre,
            ordre=lesson.ordre,
            contenu_texte=lesson.contenu_texte,
            duree_estimee=lesson.duree_estimee,
            statut="BROUILLON",
        )
        for lesson in submission.lecons
    )
    db.flush()
    contenu_snapshot = _course_content_snapshot(db, course, documents)
    db.add(
        CourseValidation(
            cours_id=course.id,
            niveau=1,
            statut="SOUMIS_N1",
            valide_par=validator.id,
            matricule_validateur=validator.matricule,
            documents_associes=documents,
            contenu_snapshot=contenu_snapshot,
            date_action=datetime.now(timezone.utc),
        )
    )
    db.add(
        Notification(
            utilisateur_id=validator.id,
            type="VALIDATION_COURS",
            message="Un nouveau cours nécessite votre validation.",
        )
    )
    db.commit()
    db.refresh(course)
    return course


def pending_courses(db: Session, validator: User) -> list[dict]:
    latest_event_id = (
        select(CourseValidation.id)
        .where(CourseValidation.cours_id == Course.id)
        .order_by(CourseValidation.date_action.desc(), CourseValidation.id.desc())
        .limit(1)
        .correlate(Course)
        .scalar_subquery()
    )
    submissions = db.scalars(
        select(CourseValidation)
        .join(Course, Course.id == CourseValidation.cours_id)
        .where(
            CourseValidation.id == latest_event_id,
            CourseValidation.statut == "SOUMIS_N1",
            Course.statut == "SOUMIS_N1",
            CourseValidation.valide_par == validator.id,
        )
        .order_by(CourseValidation.date_action.asc())
    ).all()
    return [
        _course_review_payload(db, db.get(Course, submission.cours_id), submission)
        for submission in submissions
    ]


def decide_course(
    db: Session,
    course_id: str,
    validator: User,
    decision: str,
    commentaire: str | None,
) -> Course:
    course = db.get(Course, course_id)
    if course is None:
        raise ValueError("Cours introuvable.")
    if course.statut != "SOUMIS_N1":
        raise ValueError("Ce cours n'est plus en attente de validation.")

    submission = db.scalar(
        select(CourseValidation)
        .where(CourseValidation.cours_id == course.id)
        .order_by(CourseValidation.date_action.desc(), CourseValidation.id.desc())
        .limit(1)
    )
    if (
        submission is None
        or submission.statut != "SOUMIS_N1"
        or submission.valide_par != validator.id
    ):
        raise ValueError("Ce cours ne vous est pas assigné pour validation.")

    if decision == "VALIDER":
        new_status = "VALIDE_N1"
        notification_message = "Votre cours a été validé."
    elif decision == "REFUSER":
        new_status = "REJETE_N1"
        notification_message = "Votre cours a été refusé. Consultez le motif du refus."
    else:
        new_status = "MODIFICATION_DEMANDEE"
        notification_message = "Des modifications sont demandées sur votre cours."

    course.statut = new_status
    db.add(
        CourseValidation(
            cours_id=course.id,
            niveau=1,
            statut=new_status,
            commentaire=commentaire.strip() if commentaire else None,
            valide_par=validator.id,
            matricule_validateur=validator.matricule,
            documents_associes=submission.documents_associes or [],
            contenu_snapshot=submission.contenu_snapshot,
            date_action=datetime.now(timezone.utc),
        )
    )
    db.add(
        Notification(
            utilisateur_id=course.cree_par,
            type="VALIDATION_COURS",
            message=notification_message,
        )
    )
    db.commit()
    db.refresh(course)
    return course


def publish_course(db: Session, course_id: str, manager: User) -> Course:
    course = db.get(Course, course_id)
    if course is None or course.cree_par != manager.id:
        raise ValueError("Cours introuvable ou vous n'en êtes pas le créateur.")
    if course.statut != "VALIDE_N1":
        raise ValueError("Le cours doit être validé avant sa publication.")
    course.statut = "PUBLIE"
    course.publie_le = datetime.now(timezone.utc)
    db.commit()
    db.refresh(course)
    return course


def course_history(
    db: Session,
    course_id: str,
    manager: User | None = None,
    *,
    allow_override: bool = False,
) -> dict:
    course = db.get(Course, course_id)
    if course is None:
        raise ValueError("Cours introuvable.")
    if manager and not allow_override and (
        course.cree_par != manager.id
        and course.administrateur_delegue_id != manager.id
    ):
        raise ValueError("Vous ne pouvez pas consulter l'historique de ce cours.")
    creator = db.get(User, course.cree_par)
    events = db.scalars(
        select(CourseValidation)
        .where(CourseValidation.cours_id == course_id)
        .order_by(CourseValidation.date_action.asc(), CourseValidation.id.asc())
    ).all()
    return {
        "cours_id": course.id,
        "statut": course.statut,
        "createur": {
            "id": creator.id,
            "nom": creator.nom,
            "prenom": creator.prenom,
            "matricule": creator.matricule,
        } if creator else None,
        "historique": [
            {
                "id": event.id,
                "statut": event.statut,
                "commentaire": event.commentaire,
                "valide_par": event.valide_par,
                "matricule_validateur": event.matricule_validateur,
                "documents_associes": event.documents_associes or [],
                "contenu_snapshot": event.contenu_snapshot,
                "date_action": event.date_action,
            }
            for event in events
        ],
    }

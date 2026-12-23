from typing import Any, Optional

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.orm import Session

from app.models.entities import (
    Course,
    CourseAccess,
    CourseAssignment,
    CourseModule,
    CourseValidation,
    CourseVersion,
    Fonction,
    Lesson,
    LigneProduction,
    Plan,
    Processus,
    Quiz,
    User,
)
from app.services.integrations.plpf_references import ADMINISTRATION_LINES, sync_reference
from app.schemas.cours import CourseLessonCreate, CourseModuleCreate, CourseUpdate, LessonUpdate
from app.schemas.entities import CourseCreate, LessonCreate


class CourseService:
    """Service pour la gestion des cours."""

    STATUT_BROUILLON = "BROUILLON"
    ORDRE_TEMPORAIRE = 1_000_000

    @staticmethod
    def _creer_sous_chapitres(
        db: Session,
        course: Course,
        module: CourseModule,
        parent: Lesson,
        sous_chapitres: list[CourseLessonCreate],
    ) -> None:
        for ordre, data in enumerate(sous_chapitres, start=1):
            lesson = Lesson(
                cours_id=course.id,
                module_id=module.id,
                parent_id=parent.id,
                titre=data.titre,
                ordre=ordre,
                page_pdf=data.page_pdf,
                page_pdf_fin=data.page_pdf_fin,
                contenu_texte=data.contenu_texte,
                duree_estimee=data.duree_estimee,
                statut=CourseService.STATUT_BROUILLON,
                course=course,
                module=module,
                parent=parent,
            )
            db.add(lesson)
            db.flush()
            CourseService._creer_sous_chapitres(db, course, module, lesson, data.sous_chapitres)

    @staticmethod
    def _synchroniser_lecons(
        db: Session,
        course: Course,
        module: CourseModule,
        parent: Lesson | None,
        lecons: list[CourseLessonCreate],
    ) -> None:
        statement = select(Lesson).where(Lesson.module_id == module.id)
        if parent is None:
            statement = statement.where(Lesson.parent_id.is_(None))
        else:
            statement = statement.where(Lesson.parent_id == parent.id)
        existantes = list(db.execute(statement).scalars())
        par_id = {lecon.id: lecon for lecon in existantes}
        conservees: set[str] = set()

        # Libère les ordres actuels avant de réattribuer 1..N sans collision.
        for index, lecon in enumerate(existantes, start=1):
            lecon.ordre = CourseService.ORDRE_TEMPORAIRE + index
        if existantes:
            db.flush()

        for ordre, data in enumerate(lecons, start=1):
            lecon = par_id.get(data.id) if data.id else None
            if lecon is None:
                lecon = Lesson(
                    cours_id=course.id,
                    module_id=module.id,
                )
            lecon.titre = data.titre
            lecon.ordre = ordre
            lecon.page_pdf = data.page_pdf
            lecon.page_pdf_fin = data.page_pdf_fin
            lecon.contenu_texte = data.contenu_texte
            lecon.duree_estimee = data.duree_estimee
            lecon.course = course
            lecon.module = module
            lecon.parent = parent
            lecon.statut = CourseService.STATUT_BROUILLON
            db.add(lecon)
            db.flush()
            conservees.add(lecon.id)
            CourseService._synchroniser_lecons(
                db, course, module, lecon, data.sous_chapitres
            )

        for lecon in existantes:
            if lecon.id not in conservees:
                db.delete(lecon)

    @staticmethod
    def _synchroniser_modules(
        db: Session,
        course: Course,
        modules: list[CourseModuleCreate],
    ) -> None:
        existants = {module.id: module for module in course.modules}
        conserves: set[str] = set()

        # Même précaution pour le réordonnancement des modules existants.
        for index, module in enumerate(existants.values(), start=1):
            module.ordre = CourseService.ORDRE_TEMPORAIRE + index
        if existants:
            db.flush()

        for ordre, data in enumerate(modules, start=1):
            module = existants.get(data.id) if data.id else None
            if module is None:
                module = CourseModule(
                    cours_id=course.id,
                    titre=data.titre,
                    ordre=ordre,
                    page_pdf=data.page_pdf,
                    page_pdf_fin=data.page_pdf_fin,
                    contenu_texte=data.contenu_texte,
                    course=course,
                )
                db.add(module)
                db.flush()
            else:
                module.titre = data.titre
                module.ordre = ordre
                module.page_pdf = data.page_pdf
                module.page_pdf_fin = data.page_pdf_fin
                if "contenu_texte" in data.model_fields_set:
                    module.contenu_texte = data.contenu_texte
            conserves.add(module.id)
            CourseService._synchroniser_lecons(db, course, module, None, data.lecons)

        for module in existants.values():
            if module.id not in conserves:
                db.delete(module)

    @staticmethod
    def _resolve_reference(
        db: Session,
        gpao: Session | None,
        model: type,
        key: str,
        source_id: str | None,
        parent: Processus | LigneProduction | Plan | None = None,
    ) -> Any | None:
        if source_id is None:
            return None

        reference = db.get(model, source_id)
        if reference is None:
            reference = db.scalar(select(model).where(model.source_gpao_id == source_id))

        if reference is None:
            if gpao is None:
                libelle = {
                    "processus": "Processus",
                    "ligne": "Ligne de production",
                    "plan": "Plan",
                    "fonction": "Fonction",
                }[key]
                raise ValueError(f"{libelle} avec ID {source_id} introuvable")
            reference = sync_reference(db, gpao, key, source_id, parent)
        elif parent is not None:
            foreign_key = {
                "ligne": "processus_id",
                "plan": "ligne_id",
                "fonction": "plan_id",
            }[key]
            if getattr(reference, foreign_key) != parent.id:
                if gpao is None or not reference.source_gpao_id:
                    raise ValueError(
                        f"La référence {key} n'appartient pas au parent sélectionné"
                    )
                reference = sync_reference(
                    db, gpao, key, reference.source_gpao_id, parent
                )
        return reference

    @staticmethod
    def _validate_course_references(
        db: Session,
        course_data: CourseCreate,
        gpao: Session | None = None,
    ) -> tuple[str | None, str | None, str | None, str | None]:
        processus = CourseService._resolve_reference(db, gpao, Processus, "processus", course_data.processus_id)
        if not processus:
            raise ValueError(f"Processus avec ID {course_data.processus_id} introuvable")

        if (
            processus.libelle.strip().casefold() == "production"
            and not all((course_data.ligne_id, course_data.plan_id))
        ):
            raise ValueError("La ligne et le plan sont obligatoires pour Production")

        processus_est_administration = processus.libelle.strip().casefold() == "administration"
        if processus_est_administration:
            if not course_data.ligne_id:
                raise ValueError("Une ligne est obligatoire pour le processus Administration")
            if course_data.plan_id or course_data.fonction_id:
                raise ValueError("Le processus Administration ne prend pas en charge les plans ni les fonctions")

        if course_data.plan_id and not course_data.ligne_id:
            raise ValueError("Une ligne est obligatoire pour résoudre le plan sélectionné")
        if course_data.fonction_id and not course_data.plan_id:
            raise ValueError("Un plan est obligatoire pour résoudre la fonction sélectionnée")

        ligne = CourseService._resolve_reference(
            db, gpao, LigneProduction, "ligne", course_data.ligne_id, processus
        )
        if processus_est_administration and (
            ligne is None
            or ligne.code not in {code for code, _ in ADMINISTRATION_LINES}
            or ligne.source_gpao_id != ligne.code
        ):
            raise ValueError("La ligne sélectionnée n'est pas une ligne locale Administration valide")
        plan = CourseService._resolve_reference(db, gpao, Plan, "plan", course_data.plan_id, ligne)
        fonction = CourseService._resolve_reference(
            db, gpao, Fonction, "fonction", course_data.fonction_id, plan
        )

        if course_data.cree_par:
            user = db.get(User, course_data.cree_par)
            if not user:
                raise ValueError(f"Utilisateur avec ID {course_data.cree_par} introuvable")

        return (
            course_data.cree_par,
            processus.id,
            ligne.id if ligne else None,
            plan.id if plan else None,
            fonction.id if fonction else None,
        )

    @staticmethod
    def create_course(
        db: Session,
        course_data: CourseCreate,
        gpao: Session | None = None,
        assignee: dict[str, str] | None = None,
        assignees: list[dict[str, str]] | None = None,
    ) -> Course:
        """Créer un nouveau cours."""
        auteur, processus_id, ligne_id, plan_id, fonction_id = CourseService._validate_course_references(
            db, course_data, gpao
        )

        resolved_assignees = assignees if assignees is not None else ([assignee] if assignee else [])
        primary_assignee = resolved_assignees[0] if resolved_assignees else None
        course = Course(
            titre=course_data.titre,
            description=course_data.description,
            objectifs=course_data.objectifs,
            public_cible=course_data.public_cible,
            niveau=course_data.niveau,
            ton=course_data.ton,
            pdf_url=course_data.pdf_url,
            source_modules=[module.model_dump(mode="json") for module in course_data.source_modules],
            processus_id=processus_id,
            ligne_id=ligne_id,
            plan_id=plan_id,
            fonction_id=fonction_id,
            assignation_id=primary_assignee["id"] if primary_assignee else None,
            assignation_matricule=primary_assignee["matricule"] if primary_assignee else None,
            assignation_nom=primary_assignee["nom"] if primary_assignee else None,
            administrateur_delegue_id=course_data.administrateur_delegue_id,
            cree_par=auteur,
            statut="VALIDE_N1",
            assignations=[
                CourseAssignment(
                    utilisateur_id=assignee_data["id"],
                    matricule=assignee_data["matricule"],
                    nom=assignee_data["nom"],
                )
                for assignee_data in resolved_assignees
            ],
        )

        db.add(course)
        db.flush()
        for module_data in course_data.modules:
            module = CourseModule(
                titre=module_data.titre,
                ordre=module_data.ordre,
                page_pdf=module_data.page_pdf,
                page_pdf_fin=module_data.page_pdf_fin,
                contenu_texte=module_data.contenu_texte,
                course=course,
            )
            db.add(module)
            db.flush()
            for lesson_order, lesson_data in enumerate(module_data.lecons, start=1):
                lesson = Lesson(
                    titre=lesson_data.titre,
                    ordre=lesson_order,
                    page_pdf=lesson_data.page_pdf,
                    page_pdf_fin=lesson_data.page_pdf_fin,
                    contenu_texte=lesson_data.contenu_texte,
                    duree_estimee=lesson_data.duree_estimee,
                    statut=CourseService.STATUT_BROUILLON,
                    course=course,
                    module=module,
                )
                db.add(lesson)
                db.flush()
                CourseService._creer_sous_chapitres(
                    db, course, module, lesson, lesson_data.sous_chapitres
                )

        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def get_course(db: Session, course_id: str) -> Optional[Course]:
        """Récupérer un cours par son ID."""
        return db.get(Course, course_id)

    @staticmethod
    def get_lessons(db: Session, course_id: str) -> list[Lesson]:
        """Récupérer les leçons d'un cours."""
        statement = select(Lesson).where(Lesson.cours_id == course_id).order_by(Lesson.ordre)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def get_courses(db: Session, skip: int = 0, limit: int = 100) -> list[Course]:
        """Récupérer la liste des cours avec pagination."""
        statement = select(Course).offset(skip).limit(limit)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def get_courses_by_user(db: Session, user_id: str, skip: int = 0, limit: int = 100) -> list[Course]:
        """Récupérer les cours créés ou délégués à un utilisateur."""
        statement = (
            select(Course)
            .where(
                or_(
                    Course.cree_par == user_id,
                    Course.administrateur_delegue_id == user_id,
                )
            )
            .offset(skip)
            .limit(limit)
        )
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def get_assigned_courses_by_matricule(
        db: Session,
        matricule: str,
        skip: int = 0,
        limit: int = 100,
        user_id: str | None = None,
    ) -> list[Course]:
        """Récupérer les cours publiés attribués à une matricule."""
        statement = (
            select(Course)
            .where(
                Course.statut == "PUBLIE",
                or_(
                    Course.assignation_matricule == matricule,
                    Course.assignations.any(CourseAssignment.matricule == matricule),
                    Course.autorisations.any(CourseAccess.utilisateur_id == user_id)
                    if user_id
                    else False,
                    and_(
                        Course.assignation_matricule.is_(None),
                        ~Course.assignations.any(),
                        ~Course.autorisations.any(),
                    ),
                ),
            )
            .order_by(Course.cree_le.desc())
            .offset(skip)
            .limit(limit)
        )
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_course(
        db: Session,
        course_id: str,
        course_data: CourseUpdate,
        assignee: dict[str, str] | None = None,
        assignation_demandee: bool = False,
        assignees: list[dict[str, str]] | None = None,
        gpao: Session | None = None,
    ) -> Optional[Course]:
        """Mettre à jour un cours."""
        course = db.get(Course, course_id)
        if not course:
            return None

        champs_plpf = {"processus_id", "ligne_id", "plan_id", "fonction_id"}
        modification_plpf_demandee = bool(champs_plpf & course_data.model_fields_set)
        update_values = course_data.model_dump(
            exclude_unset=True,
            exclude={
                "assignation_id",
                "assignation_ids",
                "administrateur_delegue_id",
                "modules",
                "source_modules",
                "statut",
                *champs_plpf,
            },
        )
        for key, value in update_values.items():
            if hasattr(course, key):
                setattr(course, key, value)
        if "administrateur_delegue_id" in course_data.model_fields_set:
            course.administrateur_delegue_id = course_data.administrateur_delegue_id

        if modification_plpf_demandee:
            donnees_plpf = CourseCreate(
                processus_id=(
                    course_data.processus_id
                    if "processus_id" in course_data.model_fields_set
                    else course.processus_id
                ),
                ligne_id=(
                    course_data.ligne_id
                    if "ligne_id" in course_data.model_fields_set
                    else course.ligne_id
                ),
                plan_id=(
                    course_data.plan_id
                    if "plan_id" in course_data.model_fields_set
                    else course.plan_id
                ),
                fonction_id=(
                    course_data.fonction_id
                    if "fonction_id" in course_data.model_fields_set
                    else course.fonction_id
                ),
                titre=course_data.titre or course.titre,
            )
            _, processus_id, ligne_id, plan_id, fonction_id = CourseService._validate_course_references(
                db, donnees_plpf, gpao
            )
            course.processus_id = processus_id
            course.ligne_id = ligne_id
            course.plan_id = plan_id
            course.fonction_id = fonction_id

        if assignation_demandee:
            resolved_assignees = assignees if assignees is not None else ([assignee] if assignee else [])
            primary_assignee = resolved_assignees[0] if resolved_assignees else None
            course.assignation_id = primary_assignee["id"] if primary_assignee else None
            course.assignation_matricule = primary_assignee["matricule"] if primary_assignee else None
            course.assignation_nom = primary_assignee["nom"] if primary_assignee else None
            course.assignations = [
                CourseAssignment(
                    utilisateur_id=assignee_data["id"],
                    matricule=assignee_data["matricule"],
                    nom=assignee_data["nom"],
                )
                for assignee_data in resolved_assignees
            ]

        if "modules" in course_data.model_fields_set and course_data.modules is not None:
            CourseService._synchroniser_modules(db, course, course_data.modules)

        if "source_modules" in course_data.model_fields_set and course_data.source_modules is not None:
            course.source_modules = [
                module.model_dump(mode="json") for module in course_data.source_modules
            ]

        modification_demandee = bool(
            update_values
            or assignation_demandee
            or modification_plpf_demandee
            or ("modules" in course_data.model_fields_set and course_data.modules is not None)
            or (
                "source_modules" in course_data.model_fields_set
                and course_data.source_modules is not None
            )
        )
        if modification_demandee and course.statut not in {"PUBLIE", "ARCHIVE"}:
            course.statut = "VALIDE_N1"
            course.date_publication_prevue = None

        db.commit()
        db.refresh(course)
        return course

    @staticmethod
    def delete_course(db: Session, course_id: str) -> bool:
        """Supprimer un cours."""
        course = db.get(Course, course_id)
        if not course:
            return False

        if course.statut in {"PUBLIE", "ARCHIVE"}:
            raise ValueError("Un cours publié ou archivé ne peut pas être supprimé.")

        db.execute(
            delete(Quiz).where(
                or_(
                    Quiz.cours_id == course_id,
                    Quiz.module_id.in_(
                        select(CourseModule.id).where(CourseModule.cours_id == course_id)
                    ),
                    Quiz.lecon_id.in_(
                        select(Lesson.id).where(Lesson.cours_id == course_id)
                    ),
                )
            )
        )
        db.execute(delete(CourseValidation).where(CourseValidation.cours_id == course_id))
        db.execute(delete(CourseVersion).where(CourseVersion.cours_id == course_id))
        db.delete(course)
        db.commit()
        return True

    @staticmethod
    def add_lesson(db: Session, course_id: str, lesson_data: LessonCreate) -> Lesson:
        """Ajouter une leçon à un cours."""
        course = db.get(Course, course_id)
        if not course:
            raise ValueError(f"Cours avec ID {course_id} introuvable")

        lesson = Lesson(
            cours_id=course_id,
            titre=lesson_data.titre,
            ordre=lesson_data.ordre,
            page_pdf=getattr(lesson_data, "page_pdf", None),
            page_pdf_fin=getattr(lesson_data, "page_pdf_fin", None),
            contenu_texte=lesson_data.contenu_texte,
            duree_estimee=lesson_data.duree_estimee,
            statut=CourseService.STATUT_BROUILLON,
        )

        db.add(lesson)
        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def get_lessons(db: Session, course_id: str) -> list[Lesson]:
        """Récupérer les leçons d'un cours."""
        statement = select(Lesson).where(Lesson.cours_id == course_id).order_by(Lesson.ordre)
        return list(db.execute(statement).scalars().all())

    @staticmethod
    def update_lesson(db: Session, lesson_id: str, lesson_data: LessonUpdate) -> Optional[Lesson]:
        """Mettre à jour une leçon."""
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            return None

        for key, value in lesson_data.model_dump(exclude_none=True).items():
            if hasattr(lesson, key):
                setattr(lesson, key, value)

        db.commit()
        db.refresh(lesson)
        return lesson

    @staticmethod
    def delete_lesson(db: Session, lesson_id: str) -> bool:
        """Supprimer une leçon."""
        lesson = db.get(Lesson, lesson_id)
        if not lesson:
            return False

        db.delete(lesson)
        db.commit()
        return True
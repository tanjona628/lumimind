from datetime import datetime, timezone

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.entities import EvaluationTest, Survey
from app.schemas.entities import PublicationScheduleUpdate, SurveyPublicationScheduleUpdate


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def update_survey_schedule(
    db: Session,
    survey_id: str,
    manager_id: str,
    schedule: SurveyPublicationScheduleUpdate,
) -> Survey:
    survey = db.get(Survey, survey_id)
    if survey is None or survey.cree_par != manager_id:
        raise ValueError("Sondage introuvable ou vous n'en êtes pas le créateur.")
    if survey.statut == "PUBLIE":
        raise ValueError("Un sondage déjà publié ne peut pas être reprogrammé.")
    if not schedule.allUsers and not schedule.assignedUserIds and not schedule.assignedGroupIds:
        raise ValueError("Assignez au moins un destinataire avant la publication.")

    publication_date = schedule.date_publication_prevue
    if publication_date is not None:
        publication_date = _utc(publication_date)
        if publication_date <= datetime.now(timezone.utc):
            raise ValueError("La publication programmée doit être dans le futur.")
        if survey.statut not in {"VALIDE_N1", "PLANIFIE"}:
            raise ValueError("Le sondage doit être validé avant de programmer sa publication.")
        survey.statut = "PLANIFIE"
    elif survey.statut == "PLANIFIE":
        survey.statut = "VALIDE_N1"

    end_date_supplied = "date_fin_publication" in schedule.model_fields_set
    end_date = schedule.date_fin_publication
    if end_date_supplied and end_date is not None:
        end_date = _utc(end_date)
        if end_date <= datetime.now(timezone.utc):
            raise ValueError("La date de fin doit être dans le futur.")
        if publication_date is not None and end_date <= publication_date:
            raise ValueError("La date de fin doit être postérieure à la date de publication.")

    survey.date_publication_prevue = publication_date
    settings = dict(survey.settings or {})
    if end_date_supplied:
        settings["availableUntil"] = end_date.isoformat() if end_date else ""
    if "welcomeMessage" in schedule.model_fields_set:
        settings["welcomeMessage"] = schedule.welcomeMessage or ""
    if "completionMessage" in schedule.model_fields_set:
        settings["completionMessage"] = schedule.completionMessage or ""
    if "responseMode" in schedule.model_fields_set and schedule.responseMode is not None:
        settings["responseMode"] = schedule.responseMode
    if (
        "allowSurveyEditingAfterPublication" in schedule.model_fields_set
        and schedule.allowSurveyEditingAfterPublication is not None
    ):
        settings["allowSurveyEditingAfterPublication"] = (
            schedule.allowSurveyEditingAfterPublication
        )
    manager_creation = settings.get("managerCreation")
    if not isinstance(manager_creation, dict):
        manager_creation = {}
    settings["managerCreation"] = {
        **manager_creation,
        "assignation": {
            "userIds": list(dict.fromkeys(schedule.assignedUserIds)),
            "groupIds": list(dict.fromkeys(schedule.assignedGroupIds)),
            "allUsers": schedule.allUsers,
            "excludedUserIds": list(dict.fromkeys(schedule.excludedUserIds)),
        },
    }
    survey.settings = settings
    db.commit()
    db.refresh(survey)
    return survey


def publish_survey_now(db: Session, survey_id: str, manager_id: str) -> Survey:
    survey = db.get(Survey, survey_id)
    if survey is None or survey.cree_par != manager_id:
        raise ValueError("Sondage introuvable ou vous n'en êtes pas le créateur.")
    if survey.statut not in {"VALIDE_N1", "PLANIFIE"}:
        raise ValueError("Le sondage doit être validé avant sa publication.")

    survey.statut = "PUBLIE"
    survey.publie_le = datetime.now(timezone.utc)
    survey.date_publication_prevue = None
    db.commit()
    db.refresh(survey)
    return survey


def update_test_schedule(
    db: Session,
    test_id: str,
    manager_id: str,
    schedule: PublicationScheduleUpdate,
) -> EvaluationTest:
    test = db.get(EvaluationTest, test_id)
    if test is None or test.cree_par != manager_id:
        raise ValueError("Test introuvable ou vous n'en êtes pas le créateur.")
    if test.statut == "PUBLIE":
        raise ValueError("Un test déjà publié ne peut pas être reprogrammé.")

    publication_date = schedule.date_publication_prevue
    if publication_date is not None:
        publication_date = _utc(publication_date)
        if publication_date <= datetime.now(timezone.utc):
            raise ValueError("La publication programmée doit être dans le futur.")
        if test.statut not in {"VALIDE_N1", "PLANIFIE"}:
            raise ValueError("Le test doit être validé avant de programmer sa publication.")
        test.statut = "PLANIFIE"
    elif test.statut == "PLANIFIE":
        test.statut = "VALIDE_N1"

    test.date_publication_prevue = publication_date
    db.commit()
    db.refresh(test)
    return test


def publish_test_now(db: Session, test_id: str, manager_id: str) -> EvaluationTest:
    test = db.get(EvaluationTest, test_id)
    if test is None or test.cree_par != manager_id:
        raise ValueError("Test introuvable ou vous n'en êtes pas le créateur.")
    if test.statut not in {"VALIDE_N1", "PLANIFIE"}:
        raise ValueError("Le test doit être validé avant sa publication.")

    test.statut = "PUBLIE"
    test.publie_le = datetime.now(timezone.utc)
    test.date_publication_prevue = None
    db.commit()
    db.refresh(test)
    return test


def publish_due_assessments(db: Session, now: datetime | None = None) -> int:
    due_at = _utc(now or datetime.now(timezone.utc))
    surveys = db.execute(
        update(Survey)
        .where(
            Survey.statut == "PLANIFIE",
            Survey.date_publication_prevue.is_not(None),
            Survey.date_publication_prevue <= due_at,
        )
        .values(statut="PUBLIE", publie_le=Survey.date_publication_prevue)
    )
    tests = db.execute(
        update(EvaluationTest)
        .where(
            EvaluationTest.statut == "PLANIFIE",
            EvaluationTest.date_publication_prevue.is_not(None),
            EvaluationTest.date_publication_prevue <= due_at,
        )
        .values(statut="PUBLIE", publie_le=EvaluationTest.date_publication_prevue)
    )
    db.commit()
    return (surveys.rowcount or 0) + (tests.rowcount or 0)

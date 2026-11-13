"""Création et consultation des brouillons de tests, sans passation ni résultats."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.base import obtenir_session
from app.core.gpao import obtenir_session_gpao_optionnelle
from app.dependencies import RoleChecker, decode_access_token
from app.models.entities import EvaluationTest, Fonction, LigneProduction, Plan, Processus, User
from app.services.integrations.plpf_references import sync_reference
from app.schemas.entities import (
    EvaluationTestCreate,
    EvaluationTestRead,
    PublicationScheduleUpdate,
)
from app.services.assessments.assessment_publication_service import (
    publish_test_now,
    update_test_schedule,
)

router = APIRouter(prefix="/api/tests", tags=["Tests"])
allow_manager = RoleChecker(["manager", "admin", "superadmin"])

def _reference(
    db: Session,
    gpao: Session | None,
    model: type,
    key: str,
    source_id: str,
    parent: Any | None = None,
) -> Any:
    reference = db.get(model, source_id)
    if reference is None:
        reference = db.scalar(select(model).where(model.source_gpao_id == source_id))
    if reference is None:
        if gpao is None:
            raise HTTPException(
                status_code=400,
                detail=f"Référence PLPF {key} inconnue localement et GPAO indisponible.",
            )
        return sync_reference(db, gpao, key, source_id, parent)

    if parent is not None:
        parent_key = {"ligne": "processus_id", "plan": "ligne_id", "fonction": "plan_id"}[key]
        if getattr(reference, parent_key) != parent.id:
            raise HTTPException(
                status_code=422,
                detail=f"La référence PLPF {key} ne correspond pas au niveau parent sélectionné.",
            )
    return reference


def _resolve_plpf(db: Session, gpao: Session | None, payload: EvaluationTestCreate):
    processus = _reference(db, gpao, Processus, "processus", payload.processus_id)
    is_production = processus.libelle.strip().casefold() == "production"
    if is_production and not all((payload.ligne_id, payload.plan_id, payload.fonction_id)):
        raise HTTPException(
            status_code=422,
            detail="Pour le processus Production, la ligne, le plan et la fonction sont obligatoires.",
        )
    if payload.plan_id and not payload.ligne_id:
        raise HTTPException(status_code=422, detail="Une ligne est obligatoire pour sélectionner un plan.")
    if payload.fonction_id and not payload.plan_id:
        raise HTTPException(status_code=422, detail="Un plan est obligatoire pour sélectionner une fonction.")

    ligne = (
        _reference(db, gpao, LigneProduction, "ligne", payload.ligne_id, processus)
        if payload.ligne_id
        else None
    )
    plan = (
        _reference(db, gpao, Plan, "plan", payload.plan_id, ligne)
        if payload.plan_id and ligne
        else None
    )
    fonction = (
        _reference(db, gpao, Fonction, "fonction", payload.fonction_id, plan)
        if payload.fonction_id and plan
        else None
    )
    return processus, ligne, plan, fonction


def _validate_questions(payload: EvaluationTestCreate) -> None:
    question_ids = [question.id for question in payload.questions]
    if len(question_ids) != len(set(question_ids)):
        raise HTTPException(status_code=422, detail="Chaque question doit avoir un identifiant unique.")

    single_choice_types = {"SINGLE_CHOICE", "TRUE_FALSE", "DROPDOWN"}
    choice_types = single_choice_types | {"MULTIPLE_CHOICE"}
    for index, question in enumerate(payload.questions, start=1):
        option_ids = {option.id for option in question.options}
        if question.type in choice_types:
            if len(option_ids) < 2 or any(not option.label.strip() for option in question.options):
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir au moins deux choix renseignés.",
                )
            correct_ids = set(question.correctOptionIds)
            if not correct_ids or not correct_ids.issubset(option_ids):
                raise HTTPException(
                    status_code=422,
                    detail=f"Sélectionnez une bonne réponse valide pour la question {index}.",
                )
            if question.type in single_choice_types and len(correct_ids) != 1:
                raise HTTPException(
                    status_code=422,
                    detail=f"La question {index} doit avoir exactement une bonne réponse.",
                )
        elif question.type in {"SHORT_TEXT", "NUMERIC"} and not question.correctAnswer.strip():
            raise HTTPException(
                status_code=422,
                detail=f"Renseignez la réponse attendue pour la question {index}.",
            )
        if question.showIfQuestionId:
            preceding_ids = {item.id for item in payload.questions[: index - 1]}
            if question.showIfQuestionId not in preceding_ids or not question.showIfValue.strip():
                raise HTTPException(
                    status_code=422,
                    detail=f"La règle conditionnelle de la question {index} est invalide.",
                )


def _read(
    test: EvaluationTest,
    references: tuple[
        Processus,
        LigneProduction | None,
        Plan | None,
        Fonction | None,
    ],
) -> EvaluationTestRead:
    processus, ligne, plan, fonction = references
    return EvaluationTestRead(
        id=test.id,
        titre=test.titre,
        description=test.description,
        type_test=test.type_test,
        duree_minutes=test.duree_minutes,
        processus_id=test.processus_id,
        processus_label=processus.libelle,
        ligne_id=test.ligne_id,
        ligne_label=ligne.libelle if ligne else None,
        plan_id=test.plan_id,
        plan_label=plan.libelle if plan else None,
        fonction_id=test.fonction_id,
        fonction_label=fonction.libelle if fonction else None,
        questions=test.questions,
        statut=test.statut,
        date_publication_prevue=test.date_publication_prevue,
        publie_le=test.publie_le,
        cree_par=test.cree_par,
        cree_le=test.cree_le,
    )


def _read_with_references(db: Session, test: EvaluationTest) -> EvaluationTestRead:
    references = (
        db.get(Processus, test.processus_id),
        db.get(LigneProduction, test.ligne_id) if test.ligne_id else None,
        db.get(Plan, test.plan_id) if test.plan_id else None,
        db.get(Fonction, test.fonction_id) if test.fonction_id else None,
    )
    if (
        references[0] is None
        or (test.ligne_id is not None and references[1] is None)
        or (test.plan_id is not None and references[2] is None)
        or (test.fonction_id is not None and references[3] is None)
    ):
        raise HTTPException(status_code=409, detail="Une référence PLPF du test est introuvable.")
    return _read(test, references)  # type: ignore[arg-type]


@router.get("", response_model=list[EvaluationTestRead], dependencies=[Depends(allow_manager)])
def list_tests(db: Session = Depends(obtenir_session)):
    tests = db.scalars(select(EvaluationTest).order_by(EvaluationTest.cree_le.desc())).all()
    return [_read_with_references(db, test) for test in tests]


def _creator_id(token: dict[str, Any], db: Session) -> str:
    subject = str(token.get("sub") or "")
    user = db.scalar(select(User).where(User.keycloak_subject == subject))
    if user is None:
        user = db.get(User, subject)
    if user is None:
        raise HTTPException(status_code=401, detail="Utilisateur non provisionné.")
    return user.id


@router.get("/mes", response_model=list[EvaluationTestRead], dependencies=[Depends(allow_manager)])
def list_my_tests(
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
):
    tests = db.scalars(
        select(EvaluationTest)
        .where(EvaluationTest.cree_par == _creator_id(token, db))
        .order_by(EvaluationTest.cree_le.desc())
    ).all()
    return [_read_with_references(db, test) for test in tests]


@router.post("", status_code=status.HTTP_201_CREATED, response_model=EvaluationTestRead, dependencies=[Depends(allow_manager)])
async def create_test(
    request: EvaluationTestCreate,
    db: Session = Depends(obtenir_session),
    gpao: Session | None = Depends(obtenir_session_gpao_optionnelle),
    token: dict[str, Any] = Depends(decode_access_token),
):
    _validate_questions(request)
    user_id = _creator_id(token, db)

    try:
        processus, ligne, plan, fonction = _resolve_plpf(db, gpao, request)
        test = EvaluationTest(
            titre=request.titre.strip(),
            description=request.description.strip() or None,
            type_test=request.type_test,
            duree_minutes=request.duree_minutes,
            processus_id=processus.id,
            ligne_id=ligne.id if ligne else None,
            plan_id=plan.id if plan else None,
            fonction_id=fonction.id if fonction else None,
            questions=[question.model_dump(mode="json") for question in request.questions],
            statut="BROUILLON",
            cree_par=user_id,
        )
        db.add(test)
        db.commit()
        db.refresh(test)
    except Exception:
        db.rollback()
        raise

    return _read(test, (processus, ligne, plan, fonction))


@router.post("/{test_id}/soumettre-validation", dependencies=[Depends(allow_manager)])
def submit_test_for_validation(test_id: str, db: Session = Depends(obtenir_session)):
    test = db.get(EvaluationTest, test_id)
    if test is None:
        raise HTTPException(status_code=404, detail="Test introuvable.")
    if test.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être soumis à validation.")
    if not test.questions:
        raise HTTPException(status_code=400, detail="Un test doit contenir au moins une question.")
    test.statut = "SOUMIS_N1"
    db.commit()
    db.refresh(test)
    return _read_with_references(db, test)


@router.post("/{test_id}/valider", dependencies=[Depends(RoleChecker(["admin", "superadmin"]))])
def validate_test(test_id: str, db: Session = Depends(obtenir_session)):
    test = db.get(EvaluationTest, test_id)
    if test is None:
        raise HTTPException(status_code=404, detail="Test introuvable.")
    if test.statut != "SOUMIS_N1":
        raise HTTPException(status_code=409, detail="Ce test n’est pas en attente de validation.")
    if not test.questions:
        raise HTTPException(status_code=400, detail="Un test doit contenir au moins une question.")
    test.statut = "VALIDE_N1"
    db.commit()
    db.refresh(test)
    return _read_with_references(db, test)


@router.put("/{test_id}/planification", dependencies=[Depends(allow_manager)])
def schedule_test_publication(
    test_id: str,
    schedule: PublicationScheduleUpdate,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
):
    try:
        test = update_test_schedule(db, test_id, _creator_id(token, db), schedule)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _read_with_references(db, test)


@router.post("/{test_id}/publier", dependencies=[Depends(allow_manager)])
def publish_test(
    test_id: str,
    db: Session = Depends(obtenir_session),
    token: dict[str, Any] = Depends(decode_access_token),
):
    try:
        test = publish_test_now(db, test_id, _creator_id(token, db))
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _read_with_references(db, test)


@router.delete("/{test_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(allow_manager)])
def delete_test(test_id: str, db: Session = Depends(obtenir_session)) -> None:
    test = db.get(EvaluationTest, test_id)
    if test is None:
        raise HTTPException(status_code=404, detail="Test introuvable.")
    if test.statut != "BROUILLON":
        raise HTTPException(status_code=409, detail="Seuls les brouillons peuvent être supprimés.")
    db.delete(test)
    db.commit()
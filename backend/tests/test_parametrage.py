from datetime import date, timedelta
from unittest.mock import patch

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.routers import parametrage


def test_options_plpf_ignorent_activites_expirees():
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("ATTACH DATABASE ':memory:' AS public"))
        connection.execute(text("ATTACH DATABASE ':memory:' AS geo"))
        connection.execute(
            text(
                "CREATE TABLE public.processus (id INTEGER, libelle_processus TEXT, "
                "num_processus TEXT, abbrv TEXT)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO public.processus VALUES "
                "(1, 'Production', '1', 'PRO'), (2, 'Ressources humaines', '6', 'RES'), "
                "(3, 'Support', '7', 'SUP')"
            )
        )
        connection.execute(
            text(
                "CREATE TABLE geo.vue_activite_geo ("
                "id_cgu TEXT, id_site TEXT, id_ligne TEXT, lib_ligne TEXT, "
                "id_plan TEXT, lib_plan TEXT, id_fonction TEXT, lib_fonction TEXT, "
                "id_operation TEXT, lib_operation TEXT, id_type_act TEXT, "
                "id_type_qte_act TEXT, qte_igeo TEXT, date_fin DATE)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO geo.vue_activite_geo VALUES "
                "(:id_cgu, :id_site, :id_ligne, :lib_ligne, :id_plan, "
                ":lib_plan, :id_fonction, :lib_fonction, :id_operation, "
                ":lib_operation, :id_type_act, :id_type_qte_act, :qte_igeo, :date_fin)"
            ),
            [
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-EXPIRE",
                    "lib_ligne": "Ligne expirée",
                    "id_plan": "PL-EXPIRE",
                    "lib_plan": "Plan expiré",
                    "id_fonction": "F-EXPIRE",
                    "lib_fonction": "Fonction expirée",
                    "id_operation": "OP-EXPIRE",
                    "lib_operation": "Opération expirée",
                    "id_type_act": "TYPE-1",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() - timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-ACTIF",
                    "lib_ligne": "Ligne active",
                    "id_plan": "PL-ACTIF",
                    "lib_plan": "Plan actif",
                    "id_fonction": "F-ACTIF",
                    "lib_fonction": "Fonction active",
                    "id_operation": "OP-ACTIF",
                    "lib_operation": "Opération active",
                    "id_type_act": "TYPE-1",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() + timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-SANS-FIN",
                    "lib_ligne": "Ligne sans échéance",
                    "id_plan": "PL-SANS-FIN",
                    "lib_plan": "Plan sans échéance",
                    "id_fonction": "F-SANS-FIN",
                    "lib_fonction": "Fonction sans échéance",
                    "id_operation": "OP-SANS-FIN",
                    "lib_operation": "Opération sans échéance",
                    "id_type_act": "TYPE-1",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": None,
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-EXPIRE-SEUL",
                    "lib_ligne": "Ligne du processus expiré",
                    "id_plan": "PL-EXPIRE-SEUL",
                    "lib_plan": "Plan du processus expiré",
                    "id_fonction": "F-EXPIRE-SEUL",
                    "lib_fonction": "Fonction du processus expiré",
                    "id_operation": "OP-EXPIRE-SEUL",
                    "lib_operation": "Opération expirée seulement",
                    "id_type_act": "TYPE-1",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() - timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-DP",
                    "lib_ligne": "Ligne DP",
                    "id_plan": "PL-DP",
                    "lib_plan": "Plan DP",
                    "id_fonction": "F-DP",
                    "lib_fonction": "Fonction DP",
                    "id_operation": "OP-DP",
                    "lib_operation": "Opération DP",
                    "id_type_act": "DP",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() - timedelta(days=1),
                },
                {
                    "id_cgu": "AUTRE",
                    "id_site": "AUTRE",
                    "id_ligne": "L-DP",
                    "lib_ligne": "Ligne DP",
                    "id_plan": "PL-DP-2",
                    "lib_plan": "Autre plan DP",
                    "id_fonction": "F-DP-2",
                    "lib_fonction": "Autre fonction DP",
                    "id_operation": "OP-DP-2",
                    "lib_operation": "Autre opération DP",
                    "id_type_act": "DP",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() - timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-NON-DP",
                    "lib_ligne": "Ligne autre type",
                    "id_plan": "PL-NON-DP",
                    "lib_plan": "Plan autre type",
                    "id_fonction": "F-NON-DP",
                    "lib_fonction": "Fonction autre type",
                    "id_operation": "OP-NON-DP",
                    "lib_operation": "Opération autre type",
                    "id_type_act": "TYPE-1",
                    "id_type_qte_act": "QTE-1",
                    "qte_igeo": "1",
                    "date_fin": date.today() - timedelta(days=1),
                },
            ],
        )

    parametrage.TABLE_METADATA.clear()
    parametrage.VIEW_CACHE = None
    try:
        with Session(engine) as session:
            with patch.object(parametrage, "Table", wraps=parametrage.Table) as table_factory:
                cached_table = parametrage._process_table(session)
                assert parametrage._process_table(session) is cached_table
                assert table_factory.call_count == 1

            assert parametrage._read_processes(session) == [
                {"id": "1", "label": "Production"},
                {"id": "2", "label": "Ressources humaines"},
                {"id": "3", "label": "Support"},
            ]
            assert parametrage._read_options(session, "lignes") == [
                {"id": "L-ACTIF", "label": "Ligne active"},
                {"id": "L-SANS-FIN", "label": "Ligne sans échéance"},
            ]
            assert parametrage._read_options(session, "lignes", "1") == [
                {"id": "L-ACTIF", "label": "Ligne active"},
                {"id": "L-SANS-FIN", "label": "Ligne sans échéance"},
            ]
            assert parametrage._read_production_lines(session) == [
                {"id": "L-DP", "label": "Ligne DP"},
            ]
            assert parametrage._read_options(session, "plans", "L-ACTIF") == [
                {"id": "PL-ACTIF", "label": "Plan actif"}
            ]
            assert parametrage._read_options(session, "fonctions", "PL-ACTIF") == [
                {"id": "F-ACTIF", "label": "Fonction active"}
            ]
    finally:
        parametrage.TABLE_METADATA.clear()
        parametrage.VIEW_CACHE = None
        engine.dispose()
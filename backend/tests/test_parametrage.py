from datetime import date, timedelta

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
                "(1, 'Production', '1', 'PRO'), (2, 'Ressources humaines', '6', 'RES')"
            )
        )
        connection.execute(
            text(
                "CREATE TABLE geo.vue_activite_gpao ("
                "id_cgu TEXT, id_site TEXT, id_ligne TEXT, lib_ligne TEXT, "
                "id_processus TEXT, id_plan TEXT, lib_plan TEXT, id_fonction TEXT, "
                "lib_fonction TEXT, date_fin DATE)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO geo.vue_activite_gpao VALUES "
                "(:id_cgu, :id_site, :id_ligne, :lib_ligne, :id_processus, :id_plan, "
                ":lib_plan, :id_fonction, :lib_fonction, :date_fin)"
            ),
            [
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-EXPIRE",
                    "lib_ligne": "Ligne expirée",
                    "id_processus": "1",
                    "id_plan": "PL-EXPIRE",
                    "lib_plan": "Plan expiré",
                    "id_fonction": "F-EXPIRE",
                    "lib_fonction": "Fonction expirée",
                    "date_fin": date.today() - timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-ACTIF",
                    "lib_ligne": "Ligne active",
                    "id_processus": "1",
                    "id_plan": "PL-ACTIF",
                    "lib_plan": "Plan actif",
                    "id_fonction": "F-ACTIF",
                    "lib_fonction": "Fonction active",
                    "date_fin": date.today() + timedelta(days=1),
                },
                {
                    "id_cgu": "MADAGASCAR",
                    "id_site": "TANA",
                    "id_ligne": "L-SANS-FIN",
                    "lib_ligne": "Ligne sans échéance",
                    "id_processus": "2",
                    "id_plan": "PL-SANS-FIN",
                    "lib_plan": "Plan sans échéance",
                    "id_fonction": "F-SANS-FIN",
                    "lib_fonction": "Fonction sans échéance",
                    "date_fin": None,
                },
            ],
        )

    parametrage.TABLE_METADATA.clear()
    parametrage.VIEW_CACHE = None
    try:
        with Session(engine) as session:
            assert parametrage._read_processes(session) == [
                {"id": "1", "label": "Production"},
                {"id": "2", "label": "Ressources humaines"},
            ]
            assert parametrage._read_options(session, "lignes") == [
                {"id": "L-ACTIF", "label": "Ligne active"},
                {"id": "L-SANS-FIN", "label": "Ligne sans échéance"},
            ]
            assert parametrage._read_options(session, "lignes", "1") == [
                {"id": "L-ACTIF", "label": "Ligne active"}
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
import os
import sys
import sqlalchemy as sa

SCHEMA = "public"

A_VIDER = [
    "cours", "cours_assignations", "cours_consultations", "cours_utilisateurs_autorises",
    "documents", "documents_cours_locaux", "historique_documents", "versions_documents",
    "versions_cours", "validations_cours", "modules_cours", "lecons",
    "sources_cours", "sources_lecons", "quiz", "quiz_assignations", "quiz_tentatives",
    "quiz_tentatives_sessions", "questions", "choix_reponses", "reponses_tentatives",
    "evaluations_tentatives", "tests_evaluation", "generations_ia", "notifications",
    "progressions", "inscriptions", "sessions_formation", "sondages",
    'sondage_completions', 'sondage_groupes', 'sondage_questions', 'sondage_reponses',
    'quiz_cycles_publication', 'quiz_cycles_publication_assignations', 'reclamations'
]
A_CONSERVER = {
    "utilisateurs", "roles", "utilisateur_roles", "processus",
    "lignes_production", "plans", "fonctions", "alembic_version",
    "profils_apprenant", "profils_manager", 'utilisateur_roles_plpf', "types_reclamation"
}

e = sa.create_engine(os.environ["DATABASE_URL"])
print("Base :", os.environ["DATABASE_URL"].split("@")[-1], "| schéma :", SCHEMA)

with e.connect() as c:
    existantes = {
        r[0] for r in c.execute(
            sa.text("SELECT tablename FROM pg_tables WHERE schemaname = :s"),
            {"s": SCHEMA},
        )
    }

    inconnues = [t for t in A_VIDER if t not in existantes]
    if inconnues:
        print("ARRET : tables absentes du schéma", SCHEMA, ":", inconnues)
        sys.exit(1)

    non_classees = existantes - set(A_VIDER) - A_CONSERVER
    if non_classees:
        print("ARRET : tables ni dans A_VIDER ni dans A_CONSERVER :", sorted(non_classees))
        sys.exit(1)

    fk = c.execute(sa.text("""
        SELECT child.relname AS enfant, parent.relname AS parent
        FROM pg_constraint con
        JOIN pg_class child   ON child.oid  = con.conrelid
        JOIN pg_namespace cn  ON cn.oid     = child.relnamespace
        JOIN pg_class parent  ON parent.oid = con.confrelid
        JOIN pg_namespace pn  ON pn.oid     = parent.relnamespace
        WHERE con.contype = 'f'
          AND cn.nspname = :s
          AND pn.nspname = :s
    """), {"s": SCHEMA}).fetchall()

vide = set(A_VIDER)
change = True
while change:
    change = False
    for enfant, parent in fk:
        if parent in vide and enfant not in vide:
            vide.add(enfant)
            change = True

touches = vide & A_CONSERVER
if touches:
    print("ARRET : le CASCADE viderait aussi des tables à conserver :", sorted(touches))
    sys.exit(1)

print("Tables qui seront vidées :", len(vide))
if "--go" not in sys.argv:
    print("Aperçu OK, aucune table à conserver n'est touchée. Relancez avec --go.")
    sys.exit(0)

liste = ", ".join(f'"{SCHEMA}"."{t}"' for t in sorted(vide))
with e.begin() as c:
    c.execute(sa.text(f"TRUNCATE TABLE {liste} RESTART IDENTITY"))
print("Enregistrements supprimés.")
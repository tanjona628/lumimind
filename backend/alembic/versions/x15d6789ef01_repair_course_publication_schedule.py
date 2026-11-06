"""Repair course publication schedule schema."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "x15d6789ef01"
down_revision: Union[str, Sequence[str], None] = "w14c5678def0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    course_columns = {column["name"] for column in inspector.get_columns("cours")}
    course_checks = {
        constraint["name"]: constraint.get("sqltext", "")
        for constraint in inspector.get_check_constraints("cours")
    }

    with op.batch_alter_table("cours") as batch_op:
        if "date_publication_prevue" not in course_columns:
            batch_op.add_column(
                sa.Column("date_publication_prevue", sa.DateTime(timezone=True), nullable=True)
            )
        status_check = course_checks.get("ck_cours_statut", "")
        if "PLANIFIE" not in status_check:
            if "ck_cours_statut" in course_checks:
                batch_op.drop_constraint("ck_cours_statut", type_="check")
            batch_op.create_check_constraint(
                "ck_cours_statut",
                "statut IN ('BROUILLON','SOUMIS_N1','MODIFICATION_DEMANDEE','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PLANIFIE','PUBLIE','ARCHIVE')",
            )

    module_columns = {column["name"] for column in inspector.get_columns("modules_cours")}
    if "date_ouverture" not in module_columns:
        with op.batch_alter_table("modules_cours") as batch_op:
            batch_op.add_column(
                sa.Column("date_ouverture", sa.DateTime(timezone=True), nullable=True)
            )


def downgrade() -> None:
    raise NotImplementedError(
        "Cette migration répare un schéma marqué à tort comme migré ; "
        "la suppression des colonnes détruirait les données."
    )

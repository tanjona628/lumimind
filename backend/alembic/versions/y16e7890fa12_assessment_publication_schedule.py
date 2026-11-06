"""Add publication scheduling to surveys and evaluation tests."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y16e7890fa12"
down_revision: Union[str, Sequence[str], None] = "x15d6789ef01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.add_column(sa.Column("date_publication_prevue", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("publie_le", sa.DateTime(timezone=True), nullable=True))
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','CORRECTION_REQUISE','VALIDE_N1','PLANIFIE','PUBLIE','ARCHIVE')",
        )

    with op.batch_alter_table("tests_evaluation") as batch_op:
        batch_op.add_column(sa.Column("date_publication_prevue", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("publie_le", sa.DateTime(timezone=True), nullable=True))
        batch_op.drop_constraint("ck_tests_evaluation_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_tests_evaluation_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','PLANIFIE','PUBLIE')",
        )


def downgrade() -> None:
    op.execute(
        "UPDATE tests_evaluation SET statut = 'BROUILLON' "
        "WHERE statut != 'BROUILLON'"
    )
    with op.batch_alter_table("tests_evaluation") as batch_op:
        batch_op.drop_constraint("ck_tests_evaluation_statut", type_="check")
        batch_op.create_check_constraint("ck_tests_evaluation_statut", "statut = 'BROUILLON'")
        batch_op.drop_column("publie_le")
        batch_op.drop_column("date_publication_prevue")

    op.execute(
        "UPDATE sondages SET statut = 'BROUILLON' "
        "WHERE statut IN ('VALIDE_N1', 'PLANIFIE')"
    )
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','CORRECTION_REQUISE','PUBLIE','ARCHIVE')",
        )
        batch_op.drop_column("publie_le")
        batch_op.drop_column("date_publication_prevue")

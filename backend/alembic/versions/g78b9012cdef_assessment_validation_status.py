"""Add the submitted-for-validation status to assessments."""

from typing import Sequence, Union

from alembic import op


revision: str = "g78b9012cdef"
down_revision: Union[str, None] = "f67a8901bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.drop_constraint("ck_quiz_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_quiz_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','PUBLIE','ARCHIVE')",
        )

    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','PUBLIE','ARCHIVE')",
        )


def downgrade() -> None:
    op.execute("UPDATE quiz SET statut = 'BROUILLON' WHERE statut = 'SOUMIS_N1'")
    op.execute("UPDATE sondages SET statut = 'BROUILLON' WHERE statut = 'SOUMIS_N1'")

    with op.batch_alter_table("quiz") as batch_op:
        batch_op.drop_constraint("ck_quiz_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_quiz_statut", "statut IN ('BROUILLON','PUBLIE','ARCHIVE')"
        )

    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut", "statut IN ('BROUILLON','PUBLIE','ARCHIVE')"
        )
"""Add correction requests to surveys."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "p07a8901bcde"
down_revision: Union[str, None] = "o06f789abcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','CORRECTION_REQUISE','PUBLIE','ARCHIVE')",
        )
        batch_op.add_column(sa.Column("commentaire_correction", sa.Text(), nullable=True))


def downgrade() -> None:
    op.execute("UPDATE sondages SET statut = 'BROUILLON' WHERE statut = 'CORRECTION_REQUISE'")
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("ck_sondages_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_sondages_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','PUBLIE','ARCHIVE')",
        )
        batch_op.drop_column("commentaire_correction")
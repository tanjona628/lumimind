"""Add course publication and module opening schedules."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "w14c5678def0"
down_revision: Union[str, Sequence[str], None] = "v13b4567cdef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.add_column(sa.Column("date_publication_prevue", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','MODIFICATION_DEMANDEE','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PLANIFIE','PUBLIE','ARCHIVE')",
        )
    with op.batch_alter_table("modules_cours") as batch_op:
        batch_op.add_column(sa.Column("date_ouverture", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("modules_cours") as batch_op:
        batch_op.drop_column("date_ouverture")
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.drop_column("date_publication_prevue")
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','MODIFICATION_DEMANDEE','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PUBLIE','ARCHIVE')",
        )

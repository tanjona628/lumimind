"""Add hierarchical course approval status and validator matricule."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d45e678fa901"
down_revision: Union[str, None] = "c34e567fa890"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','MODIFICATION_DEMANDEE','VALIDE_N1',"
            "'REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PUBLIE','ARCHIVE')",
        )

    op.add_column(
        "validations_cours",
        sa.Column("matricule_validateur", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "validations_cours",
        sa.Column("documents_associes", sa.JSON(), nullable=True),
    )
    op.add_column(
        "validations_cours",
        sa.Column("contenu_snapshot", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("validations_cours", "contenu_snapshot")
    op.drop_column("validations_cours", "documents_associes")
    op.drop_column("validations_cours", "matricule_validateur")
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','REJETE_N1','SOUMIS_N2',"
            "'VALIDE_N2','REJETE_N2','PUBLIE','ARCHIVE')",
        )

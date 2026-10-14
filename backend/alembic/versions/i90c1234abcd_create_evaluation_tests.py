"""Create draft cognitive and recruitment tests."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "i90c1234abcd"
down_revision: Union[str, None] = "h89b0123cdef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tests_evaluation",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("type_test", sa.String(length=30), nullable=False),
        sa.Column("duree_minutes", sa.Integer(), nullable=True),
        sa.Column("processus_id", sa.String(length=36), nullable=False),
        sa.Column("ligne_id", sa.String(length=36), nullable=False),
        sa.Column("plan_id", sa.String(length=36), nullable=False),
        sa.Column("fonction_id", sa.String(length=36), nullable=False),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("statut", sa.String(length=20), nullable=False),
        sa.Column("cree_par", sa.String(length=36), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("type_test IN ('COGNITIF','EMBAUCHE')", name="ck_tests_evaluation_type"),
        sa.CheckConstraint("statut = 'BROUILLON'", name="ck_tests_evaluation_statut"),
        sa.ForeignKeyConstraint(["fonction_id"], ["fonctions.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["ligne_id"], ["lignes_production.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["plan_id"], ["plans.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["processus_id"], ["processus.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["cree_par"], ["utilisateurs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("tests_evaluation")
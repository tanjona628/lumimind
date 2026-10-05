"""Persist assessment settings and survey drafts."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c34e567fa890"
down_revision: Union[str, None] = "b23d456ef789"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("quiz", sa.Column("settings", sa.JSON(), nullable=True))
    op.execute(sa.text("UPDATE quiz SET settings = '{}' WHERE settings IS NULL"))
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.alter_column("settings", existing_type=sa.JSON(), nullable=False)

    op.create_table(
        "sondages",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("settings", sa.JSON(), nullable=False),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("statut", sa.String(length=20), nullable=False),
        sa.Column("cree_par", sa.String(length=36), nullable=False),
        sa.Column(
            "cree_le",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "mis_a_jour_le",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "statut IN ('BROUILLON','PUBLIE','ARCHIVE')", name="ck_sondages_statut"
        ),
        sa.ForeignKeyConstraint(["cree_par"], ["utilisateurs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("sondages")
    op.drop_column("quiz", "settings")

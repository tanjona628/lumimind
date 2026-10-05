"""Persist course modules and attach lessons to their module."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d45f6789abcd"
down_revision: Union[str, None] = "c34e567fa890"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "modules_cours",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("ordre", sa.Integer(), nullable=False),
        sa.CheckConstraint("ordre > 0"),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cours_id", "ordre"),
    )
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.add_column(sa.Column("module_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_lecons_module_id_modules_cours",
            "modules_cours",
            ["module_id"],
            ["id"],
            ondelete="CASCADE",
        )


def downgrade() -> None:
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.drop_constraint("fk_lecons_module_id_modules_cours", type_="foreignkey")
        batch_op.drop_column("module_id")
    op.drop_table("modules_cours")
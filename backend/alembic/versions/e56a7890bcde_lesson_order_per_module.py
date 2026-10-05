"""Scope lesson ordering to its course module."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e56a7890bcde"
down_revision: Union[str, None] = "d45f6789abcd"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.drop_constraint("lecons_cours_id_ordre_key", type_="unique")
        batch_op.create_unique_constraint(
            "uq_lecons_module_ordre", ["module_id", "ordre"]
        )

    op.create_index(
        "uq_lecons_legacy_cours_ordre",
        "lecons",
        ["cours_id", "ordre"],
        unique=True,
        postgresql_where=sa.text("module_id IS NULL"),
        sqlite_where=sa.text("module_id IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_lecons_legacy_cours_ordre", table_name="lecons")
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.drop_constraint("uq_lecons_module_ordre", type_="unique")
        batch_op.create_unique_constraint(
            "lecons_cours_id_ordre_key", ["cours_id", "ordre"]
        )
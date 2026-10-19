"""Scope lesson ordering to its course module."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e56a7890bcde"
down_revision: Union[str, None] = "d45f6789abcd"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if op.get_context().dialect.name == "sqlite":
        with op.batch_alter_table(
            "lecons",
            naming_convention={
                "uq": "uq_%(table_name)s_%(column_0_name)s_%(column_1_name)s"
            },
        ) as batch_op:
            batch_op.drop_constraint("uq_lecons_cours_id_ordre", type_="unique")
            batch_op.create_unique_constraint(
                "uq_lecons_module_ordre", ["module_id", "ordre"]
            )
    else:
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
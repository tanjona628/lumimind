"""Attach quizzes to course modules."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "s10d1234ef56"
down_revision: Union[str, None] = "r09c0123def4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.add_column(sa.Column("module_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_quiz_module_id_modules_cours",
            "modules_cours",
            ["module_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.drop_constraint("fk_quiz_module_id_modules_cours", type_="foreignkey")
        batch_op.drop_column("module_id")
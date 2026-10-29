"""Cascade delete on course removal: validations, quiz, versions, generations, sessions, sources, lessons."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'bc6f59b87569'
down_revision: Union[str, None] = 'o06f789abcde'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _set_course_delete_action(table: str, constraint: str, action: str) -> None:
    with op.batch_alter_table(
        table,
        naming_convention={"fk": "%(table_name)s_%(column_0_name)s_fkey"},
    ) as batch_op:
        batch_op.drop_constraint(constraint, type_="foreignkey")
        batch_op.create_foreign_key(
            constraint,
            "cours",
            ["cours_id"],
            ["id"],
            ondelete=action,
        )


def upgrade() -> None:
    for table, constraint in (
        ("validations_cours", "validations_cours_cours_id_fkey"),
        ("quiz", "quiz_cours_id_fkey"),
        ("versions_cours", "versions_cours_cours_id_fkey"),
        ("generations_ia", "generations_ia_cours_id_fkey"),
        ("sessions_formation", "sessions_formation_cours_id_fkey"),
        ("sources_cours", "sources_cours_cours_id_fkey"),
        ("lecons", "lecons_cours_id_fkey"),
    ):
        _set_course_delete_action(table, constraint, "CASCADE")


def downgrade() -> None:
    for table, constraint in (
        ("lecons", "lecons_cours_id_fkey"),
        ("sources_cours", "sources_cours_cours_id_fkey"),
        ("sessions_formation", "sessions_formation_cours_id_fkey"),
        ("generations_ia", "generations_ia_cours_id_fkey"),
        ("versions_cours", "versions_cours_cours_id_fkey"),
        ("quiz", "quiz_cours_id_fkey"),
        ("validations_cours", "validations_cours_cours_id_fkey"),
    ):
        _set_course_delete_action(table, constraint, "RESTRICT")

"""Cascade delete on course removal: validations, quiz, versions, generations, sessions, sources, lessons."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'bc6f59b87569'
down_revision: Union[str, None] = 'o06f789abcde'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # validations_cours -> cours
    op.drop_constraint("validations_cours_cours_id_fkey", "validations_cours", type_="foreignkey")
    op.create_foreign_key(
        "validations_cours_cours_id_fkey",
        "validations_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # quiz -> cours
    op.drop_constraint("quiz_cours_id_fkey", "quiz", type_="foreignkey")
    op.create_foreign_key(
        "quiz_cours_id_fkey",
        "quiz",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # versions_cours -> cours
    op.drop_constraint("versions_cours_cours_id_fkey", "versions_cours", type_="foreignkey")
    op.create_foreign_key(
        "versions_cours_cours_id_fkey",
        "versions_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # generations_ia -> cours
    op.drop_constraint("generations_ia_cours_id_fkey", "generations_ia", type_="foreignkey")
    op.create_foreign_key(
        "generations_ia_cours_id_fkey",
        "generations_ia",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # sessions_formation -> cours
    op.drop_constraint("sessions_formation_cours_id_fkey", "sessions_formation", type_="foreignkey")
    op.create_foreign_key(
        "sessions_formation_cours_id_fkey",
        "sessions_formation",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # sources_cours -> cours
    op.drop_constraint("sources_cours_cours_id_fkey", "sources_cours", type_="foreignkey")
    op.create_foreign_key(
        "sources_cours_cours_id_fkey",
        "sources_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )

    # lecons -> cours (for lessons not attached to a module)
    op.drop_constraint("lecons_cours_id_fkey", "lecons", type_="foreignkey")
    op.create_foreign_key(
        "lecons_cours_id_fkey",
        "lecons",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    # Revert to RESTRICT
    op.drop_constraint("lecons_cours_id_fkey", "lecons", type_="foreignkey")
    op.create_foreign_key(
        "lecons_cours_id_fkey",
        "lecons",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("sources_cours_cours_id_fkey", "sources_cours", type_="foreignkey")
    op.create_foreign_key(
        "sources_cours_cours_id_fkey",
        "sources_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("sessions_formation_cours_id_fkey", "sessions_formation", type_="foreignkey")
    op.create_foreign_key(
        "sessions_formation_cours_id_fkey",
        "sessions_formation",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("generations_ia_cours_id_fkey", "generations_ia", type_="foreignkey")
    op.create_foreign_key(
        "generations_ia_cours_id_fkey",
        "generations_ia",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("versions_cours_cours_id_fkey", "versions_cours", type_="foreignkey")
    op.create_foreign_key(
        "versions_cours_cours_id_fkey",
        "versions_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("quiz_cours_id_fkey", "quiz", type_="foreignkey")
    op.create_foreign_key(
        "quiz_cours_id_fkey",
        "quiz",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_constraint("validations_cours_cours_id_fkey", "validations_cours", type_="foreignkey")
    op.create_foreign_key(
        "validations_cours_cours_id_fkey",
        "validations_cours",
        "cours",
        ["cours_id"],
        ["id"],
        ondelete="RESTRICT",
    )

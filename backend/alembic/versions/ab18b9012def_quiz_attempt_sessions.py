"""Track timed quiz attempts from their start time."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "ab18b9012def"
down_revision: Union[str, Sequence[str], None] = "aa18b9012def"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "quiz_tentatives_sessions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("quiz_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.Column(
            "demarree_le",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("soumise_le", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["quiz_id"], ["quiz.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["utilisateur_id"], ["utilisateurs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_quiz_tentatives_sessions_quiz_user",
        "quiz_tentatives_sessions",
        ["quiz_id", "utilisateur_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_quiz_tentatives_sessions_quiz_user",
        table_name="quiz_tentatives_sessions",
    )
    op.drop_table("quiz_tentatives_sessions")

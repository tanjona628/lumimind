"""Add persistent quiz storage."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b23d456ef789"
down_revision: Union[str, None] = "a12bc345de67"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "quiz",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("cours_id", sa.String(length=36), nullable=True),
        sa.Column("lecon_id", sa.String(length=36), nullable=True),
        sa.Column("document_id", sa.String(length=36), nullable=True),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("niveau", sa.String(length=30), nullable=False),
        sa.Column("langue", sa.String(length=10), nullable=False),
        sa.Column("duree_minutes", sa.Integer(), nullable=True),
        sa.Column("statut", sa.String(length=20), nullable=False),
        sa.Column("cree_par", sa.String(length=36), nullable=False),
        sa.Column("cree_le", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.CheckConstraint("statut IN ('BROUILLON','PUBLIE','ARCHIVE')", name="ck_quiz_statut"),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["lecon_id"], ["lecons.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["cree_par"], ["utilisateurs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("quiz")

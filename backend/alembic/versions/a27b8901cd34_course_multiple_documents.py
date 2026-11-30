"""Add multiple local documents to courses."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a27b8901cd34"
down_revision: Union[str, Sequence[str], None] = "z17f8901ab23"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "documents_cours_locaux",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("nom", sa.String(length=255), nullable=False),
        sa.Column("format", sa.String(length=10), nullable=False),
        sa.Column("ordre", sa.Integer(), nullable=False),
        sa.Column("source_modules", sa.JSON(), nullable=False),
        sa.CheckConstraint("ordre > 0"),
        sa.CheckConstraint("format IN ('pdf','docx','pptx','xlsx')"),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cours_id", "ordre"),
    )


def downgrade() -> None:
    op.drop_table("documents_cours_locaux")

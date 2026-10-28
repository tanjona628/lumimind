"""Add per-course access grants by employee matricule."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e56f789ab012"
down_revision: Union[str, None] = "d45e678fa901"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "cours_utilisateurs_autorises",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["utilisateur_id"], ["utilisateurs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cours_id", "utilisateur_id"),
    )


def downgrade() -> None:
    op.drop_table("cours_utilisateurs_autorises")

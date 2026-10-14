"""Support multiple Keycloak assignees per course."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "l03a4567bcde"
down_revision: Union[str, None] = "k02e3456cdef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "cours_assignations",
        sa.Column(
            "cours_id",
            sa.String(length=36),
            sa.ForeignKey("cours.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("utilisateur_id", sa.String(length=255), nullable=False),
        sa.Column("matricule", sa.String(length=100), nullable=True),
        sa.Column("nom", sa.String(length=255), nullable=False),
        sa.PrimaryKeyConstraint("cours_id", "utilisateur_id"),
    )
    op.create_index(
        "ix_cours_assignations_utilisateur_id",
        "cours_assignations",
        ["utilisateur_id"],
    )
    op.execute(
        sa.text(
            "INSERT INTO cours_assignations (cours_id, utilisateur_id, matricule, nom) "
            "SELECT id, assignation_id, assignation_matricule, "
            "COALESCE(assignation_nom, assignation_matricule, assignation_id) "
            "FROM cours WHERE assignation_id IS NOT NULL"
        )
    )


def downgrade() -> None:
    op.drop_index("ix_cours_assignations_utilisateur_id", table_name="cours_assignations")
    op.drop_table("cours_assignations")
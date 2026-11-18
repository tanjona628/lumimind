"""Track learner course consultations."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a18b9012cdef"
down_revision: Union[str, Sequence[str], None] = "z17f8901ab23"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "cours_consultations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.Column(
            "consulte_le",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["utilisateur_id"], ["utilisateurs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cours_id", "utilisateur_id"),
    )
    op.create_index(
        "ix_cours_consultations_cours_id", "cours_consultations", ["cours_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_cours_consultations_cours_id", table_name="cours_consultations")
    op.drop_table("cours_consultations")

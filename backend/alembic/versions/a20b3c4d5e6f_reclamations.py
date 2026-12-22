"""Create learner complaints with manager replies."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a20b3c4d5e6f"
down_revision: Union[str, Sequence[str], None] = "634f7003bef8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "reclamations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("statut", sa.String(length=20), nullable=False),
        sa.Column("reponse", sa.Text(), nullable=True),
        sa.Column("traite_par_id", sa.String(length=36), nullable=True),
        sa.Column(
            "cree_le",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "modifie_le",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "statut IN ('NOUVELLE','EN_COURS','RESOLUE','REJETEE')",
            name="ck_reclamations_statut",
        ),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["traite_par_id"], ["utilisateurs.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["utilisateur_id"], ["utilisateurs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_reclamations_cours_statut", "reclamations", ["cours_id", "statut"]
    )
    op.create_index("ix_reclamations_utilisateur", "reclamations", ["utilisateur_id"])


def downgrade() -> None:
    op.drop_index("ix_reclamations_utilisateur", table_name="reclamations")
    op.drop_index("ix_reclamations_cours_statut", table_name="reclamations")
    op.drop_table("reclamations")

"""Add reclamation types and seed the default ones."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7f8a9b0c1d2"
down_revision: Union[str, Sequence[str], None] = "d34e567fa890"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "types_reclamation",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("libelle", sa.String(length=80), nullable=False),
        sa.Column(
            "actif",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column(
            "cree_le",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("libelle", name="uq_types_reclamation_libelle"),
    )

    defaults = (
        ("3f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b", "Conditions de travail"),
        ("4a2b3c4d-5e6f-4071-9b8c-0d1e2f3a4b5c", "Retour de formation"),
        ("5b3c4d5e-6f70-4182-8c9d-1e2f3a4b5c6d", "Relations professionnelles"),
        ("6c4d5e6f-7081-4293-9dae-2f3a4b5c6d7e", "Organisation et information"),
    )
    for type_id, libelle in defaults:
        op.execute(
            sa.text(
                "INSERT INTO types_reclamation (id, libelle, actif, cree_le) "
                "VALUES (:id, :libelle, :actif, CURRENT_TIMESTAMP)"
            ).bindparams(id=type_id, libelle=libelle, actif=True)
        )


def downgrade() -> None:
    op.drop_table("types_reclamation")
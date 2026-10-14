"""Persist immutable course submissions and correction requests."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "n05f6789abcd"
down_revision: Union[str, None] = "m04b5678cdef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.add_column(
            sa.Column("numero_version", sa.Integer(), server_default="0", nullable=False)
        )
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','CORRECTION_REQUISE','PUBLIE','ARCHIVE')",
        )

    op.create_table(
        "versions_cours",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cours_id", sa.String(length=36), nullable=False),
        sa.Column("numero_version", sa.Integer(), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("soumis_par", sa.String(length=36), nullable=False),
        sa.Column(
            "soumis_le",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["cours_id"], ["cours.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["soumis_par"], ["utilisateurs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cours_id", "numero_version", name="uq_versions_cours_numero"),
    )


def downgrade() -> None:
    op.drop_table("versions_cours")
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint("ck_cours_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_cours_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','REJETE_N1','SOUMIS_N2','VALIDE_N2','REJETE_N2','PUBLIE','ARCHIVE')",
        )
        batch_op.drop_column("numero_version")
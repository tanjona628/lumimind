"""Persist administrator and manager roles with optional PLPF scopes."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a231ef987654"
down_revision: Union[str, Sequence[str], None] = "c18d9f0a2b31"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "utilisateur_roles_plpf",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("matricule", sa.String(length=100), nullable=False),
        sa.Column("role_code", sa.String(length=20), nullable=False),
        sa.Column("processus_id", sa.String(length=36), nullable=True),
        sa.Column("ligne_id", sa.String(length=36), nullable=True),
        sa.Column("plan_id", sa.String(length=36), nullable=True),
        sa.Column("fonction_id", sa.String(length=36), nullable=True),
        sa.Column("affecte_par_id", sa.String(length=36), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role_code IN ('admin', 'manager')",
            name="ck_utilisateur_roles_plpf_role",
        ),
        sa.CheckConstraint(
            "(role_code = 'admin' AND processus_id IS NULL AND ligne_id IS NULL "
            "AND plan_id IS NULL AND fonction_id IS NULL) OR "
            "(role_code = 'manager' AND processus_id IS NOT NULL)",
            name="ck_utilisateur_roles_plpf_scope",
        ),
        sa.ForeignKeyConstraint(
            ["processus_id"], ["processus.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["ligne_id"], ["lignes_production.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["plan_id"], ["plans.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["fonction_id"], ["fonctions.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["affecte_par_id"], ["utilisateurs.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_utilisateur_roles_plpf_matricule_role",
        "utilisateur_roles_plpf",
        ["matricule", "role_code"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_utilisateur_roles_plpf_matricule_role",
        table_name="utilisateur_roles_plpf",
    )
    op.drop_table("utilisateur_roles_plpf")

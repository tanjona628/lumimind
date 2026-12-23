"""Allow process-scoped complaint responsible users."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c23d456ef790"
down_revision: Union[str, Sequence[str], None] = "b21c3d4e5f67"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("utilisateur_roles_plpf") as batch_op:
        batch_op.drop_constraint("ck_utilisateur_roles_plpf_role", type_="check")
        batch_op.drop_constraint("ck_utilisateur_roles_plpf_scope", type_="check")
        batch_op.alter_column(
            "role_code",
            existing_type=sa.String(length=20),
            type_=sa.String(length=30),
            existing_nullable=False,
        )
        batch_op.create_check_constraint(
            "ck_utilisateur_roles_plpf_role",
            "role_code IN ('admin', 'manager', 'reclamation_responsable')",
        )
        batch_op.create_check_constraint(
            "ck_utilisateur_roles_plpf_scope",
            "(role_code = 'admin' AND processus_id IS NULL AND ligne_id IS NULL "
            "AND plan_id IS NULL AND fonction_id IS NULL) OR "
            "(role_code = 'manager' AND processus_id IS NOT NULL) OR "
            "(role_code = 'reclamation_responsable' AND processus_id IS NOT NULL "
            "AND ligne_id IS NULL AND plan_id IS NULL AND fonction_id IS NULL)",
        )


def downgrade() -> None:
    op.execute(
        "DELETE FROM utilisateur_roles_plpf "
        "WHERE role_code = 'reclamation_responsable'"
    )
    with op.batch_alter_table("utilisateur_roles_plpf") as batch_op:
        batch_op.drop_constraint("ck_utilisateur_roles_plpf_role", type_="check")
        batch_op.drop_constraint("ck_utilisateur_roles_plpf_scope", type_="check")
        batch_op.alter_column(
            "role_code",
            existing_type=sa.String(length=30),
            type_=sa.String(length=20),
            existing_nullable=False,
        )
        batch_op.create_check_constraint(
            "ck_utilisateur_roles_plpf_role",
            "role_code IN ('admin', 'manager')",
        )
        batch_op.create_check_constraint(
            "ck_utilisateur_roles_plpf_scope",
            "(role_code = 'admin' AND processus_id IS NULL AND ligne_id IS NULL "
            "AND plan_id IS NULL AND fonction_id IS NULL) OR "
            "(role_code = 'manager' AND processus_id IS NOT NULL)",
        )

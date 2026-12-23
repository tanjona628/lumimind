"""Add responsable_matricule to reclamations."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d34e567fa890"
down_revision: Union[str, Sequence[str], None] = "c23d456ef790"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("reclamations") as batch_op:
        batch_op.add_column(
            sa.Column("responsable_matricule", sa.String(length=100), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("reclamations") as batch_op:
        batch_op.drop_column("responsable_matricule")
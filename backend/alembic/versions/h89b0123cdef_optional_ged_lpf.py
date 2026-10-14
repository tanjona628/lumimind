"""Allow process-only GED classification outside Production."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "h89b0123cdef"
down_revision: Union[str, None] = "g78b9012cdef"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("documents") as batch_op:
        batch_op.alter_column("ligne_id", existing_type=sa.String(length=36), nullable=True)
        batch_op.alter_column("plan_id", existing_type=sa.String(length=36), nullable=True)
        batch_op.alter_column("fonction_id", existing_type=sa.String(length=36), nullable=True)


def downgrade() -> None:
    with op.batch_alter_table("documents") as batch_op:
        batch_op.alter_column("ligne_id", existing_type=sa.String(length=36), nullable=False)
        batch_op.alter_column("plan_id", existing_type=sa.String(length=36), nullable=False)
        batch_op.alter_column("fonction_id", existing_type=sa.String(length=36), nullable=False)
"""Allow courses outside Production to omit line, plan, and function."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a12bc345de67"
down_revision: Union[str, None] = "0c6652520cbf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.alter_column("ligne_id", existing_type=sa.String(length=36), nullable=True)
        batch_op.alter_column("plan_id", existing_type=sa.String(length=36), nullable=True)
        batch_op.alter_column("fonction_id", existing_type=sa.String(length=36), nullable=True)


def downgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.alter_column("ligne_id", existing_type=sa.String(length=36), nullable=False)
        batch_op.alter_column("plan_id", existing_type=sa.String(length=36), nullable=False)
        batch_op.alter_column("fonction_id", existing_type=sa.String(length=36), nullable=False)
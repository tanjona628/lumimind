"""Store the complete imported course structure separately."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "q08b9012def"
down_revision: Union[str, None] = "p07a8901bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.add_column(sa.Column("source_modules", sa.JSON(), nullable=False, server_default="[]"))


def downgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_column("source_modules")
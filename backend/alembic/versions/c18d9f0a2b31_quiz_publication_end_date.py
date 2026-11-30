"""Add an automatic end date to quiz publication."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c18d9f0a2b31"
down_revision: Union[str, Sequence[str], None] = "ab18b9012def"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.add_column(
            sa.Column("date_fin_publication", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.drop_column("date_fin_publication")

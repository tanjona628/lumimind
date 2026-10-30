"""Store PDF page ranges on course modules and lessons."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "v13b4567cdef"
down_revision: Union[str, Sequence[str], None] = (
    "s10d1234abcd",
    "u12a3456bcde",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("modules_cours") as batch_op:
        batch_op.add_column(sa.Column("page_pdf_fin", sa.Integer(), nullable=True))
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.add_column(sa.Column("page_pdf_fin", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.drop_column("page_pdf_fin")
    with op.batch_alter_table("modules_cours") as batch_op:
        batch_op.drop_column("page_pdf_fin")

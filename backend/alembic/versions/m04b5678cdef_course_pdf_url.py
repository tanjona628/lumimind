"""Store an optional PDF URL on courses."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "m04b5678cdef"
down_revision: Union[str, None] = "l03a4567bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cours", sa.Column("pdf_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("cours", "pdf_url")
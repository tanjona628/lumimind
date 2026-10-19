"""Merge the course source structure migration with the main head."""

from typing import Sequence, Union

from alembic import op


revision: str = "r09c0123def4"
down_revision: Union[str, tuple[str, str]] = ("aecfe04fd5a8", "q08b9012def")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

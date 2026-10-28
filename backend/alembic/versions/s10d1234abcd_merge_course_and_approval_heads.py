"""Merge course approval and source module migration heads."""

from typing import Sequence, Union


revision: str = "s10d1234abcd"
down_revision: Union[str, Sequence[str], None] = (
    "p06g789abcd",
    "r09c0123def4",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

"""Merge course-module and course-approval migration branches."""

from typing import Sequence, Union


revision: str = "p06g789abcd"
down_revision: Union[str, Sequence[str], None] = (
    "e56f789ab012",
    "n05f6789abcd",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

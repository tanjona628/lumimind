"""Reserve the local Administration line identifiers."""

from typing import Sequence, Union

from alembic import op


revision: str = "u12a3456bcde"
down_revision: Union[str, None] = "t11a2345bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

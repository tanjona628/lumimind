"""merge_heads"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'aecfe04fd5a8'
down_revision: Union[str, None] = ('bc6f59b87569', 'p07a8901bcde')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

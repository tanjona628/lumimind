"""merge heads"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '634f7003bef8'
down_revision: Union[str, None] = ('a19b2c3d4e5f', 'a27c9012def4')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

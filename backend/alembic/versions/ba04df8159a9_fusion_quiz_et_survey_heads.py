"""fusion quiz et survey heads"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'ba04df8159a9'
down_revision: Union[str, None] = ('a9b8c7d6e5f4', 'b28c9012def3')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

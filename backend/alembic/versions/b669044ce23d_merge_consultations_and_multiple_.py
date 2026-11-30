"""merge consultations and multiple documents"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b669044ce23d'
down_revision: Union[str, None] = ('a18b9012cdef', 'a27b8901cd34')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass

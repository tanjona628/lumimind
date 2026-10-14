"""Store Keycloak assignee details on courses."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "k02e3456cdef"
down_revision: Union[str, None] = "j91d2345bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cours", sa.Column("assignation_id", sa.String(length=255), nullable=True))
    op.add_column("cours", sa.Column("assignation_matricule", sa.String(length=100), nullable=True))
    op.add_column("cours", sa.Column("assignation_nom", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("cours", "assignation_nom")
    op.drop_column("cours", "assignation_matricule")
    op.drop_column("cours", "assignation_id")
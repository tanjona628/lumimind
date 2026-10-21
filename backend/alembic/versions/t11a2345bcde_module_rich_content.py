"""Add rich content to course modules."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "t11a2345bcde"
down_revision: Union[str, None] = "s10d1234ef56"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("modules_cours", sa.Column("contenu_texte", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("modules_cours", "contenu_texte")

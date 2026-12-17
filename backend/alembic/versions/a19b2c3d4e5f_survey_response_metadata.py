"""Store survey response timing and client IP metadata."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a19b2c3d4e5f"
down_revision: Union[str, Sequence[str], None] = "z17f8901ab23"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "sondage_reponses",
        sa.Column("date_lancement", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "sondage_reponses",
        sa.Column("adresse_ip", sa.String(length=45), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("sondage_reponses", "adresse_ip")
    op.drop_column("sondage_reponses", "date_lancement")

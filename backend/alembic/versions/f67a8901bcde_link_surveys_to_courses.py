"""Link surveys to courses."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f67a8901bcde"
down_revision: Union[str, None] = "e56a7890bcde"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.add_column(sa.Column("cours_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_sondages_cours_id_cours",
            "cours",
            ["cours_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    with op.batch_alter_table("sondages") as batch_op:
        batch_op.drop_constraint("fk_sondages_cours_id_cours", type_="foreignkey")
        batch_op.drop_column("cours_id")

"""Route complaints to a process and classify their type."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b21c3d4e5f67"
down_revision: Union[str, Sequence[str], None] = "a20b3c4d5e6f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("reclamations") as batch_op:
        batch_op.add_column(sa.Column("type_reclamation", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("processus_id", sa.String(length=36), nullable=True))

    op.execute(
        "UPDATE reclamations "
        "SET processus_id = (SELECT cours.processus_id FROM cours "
        "WHERE cours.id = reclamations.cours_id)"
    )
    op.execute("UPDATE reclamations SET type_reclamation = 'Autre' WHERE type_reclamation IS NULL")

    with op.batch_alter_table("reclamations") as batch_op:
        batch_op.alter_column(
            "type_reclamation",
            existing_type=sa.String(length=80),
            nullable=False,
        )
        batch_op.alter_column(
            "processus_id",
            existing_type=sa.String(length=36),
            nullable=False,
        )
        batch_op.alter_column(
            "cours_id",
            existing_type=sa.String(length=36),
            nullable=True,
        )
        batch_op.drop_index("ix_reclamations_cours_statut")
        batch_op.create_foreign_key(
            "fk_reclamations_processus_id_processus",
            "processus",
            ["processus_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_index(
            "ix_reclamations_processus_statut",
            ["processus_id", "statut"],
        )


def downgrade() -> None:
    with op.batch_alter_table("reclamations") as batch_op:
        batch_op.drop_index("ix_reclamations_processus_statut")
        batch_op.drop_constraint("fk_reclamations_processus_id_processus", type_="foreignkey")
        batch_op.drop_column("processus_id")
        batch_op.drop_column("type_reclamation")
        batch_op.alter_column(
            "cours_id",
            existing_type=sa.String(length=36),
            nullable=False,
        )
        batch_op.create_index(
            "ix_reclamations_cours_statut",
            ["cours_id", "statut"],
        )

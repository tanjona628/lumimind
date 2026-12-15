"""Add conditional survey groups and response tracking."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a27c9012def4"
down_revision: Union[str, Sequence[str], None] = "ba04df8159a9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sondage_groupes") as batch_op:
        batch_op.add_column(sa.Column("visible_if", sa.JSON(), nullable=True))

    op.create_table(
        "sondage_reponses",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("sondage_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=True),
        sa.Column("reponses", sa.JSON(), nullable=False),
        sa.Column("soumise_le", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["sondage_id"],
            ["sondages.id"],
            name="fk_sondage_reponses_sondage_id_sondages",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["utilisateur_id"],
            ["utilisateurs.id"],
            name="fk_sondage_reponses_utilisateur_id_utilisateurs",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_sondage_reponses_sondage",
        "sondage_reponses",
        ["sondage_id"],
    )

    op.create_table(
        "sondage_completions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("sondage_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.Column(
            "completed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["sondage_id"],
            ["sondages.id"],
            name="fk_sondage_completions_sondage_id_sondages",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["utilisateur_id"],
            ["utilisateurs.id"],
            name="fk_sondage_completions_utilisateur_id_utilisateurs",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "sondage_id",
            "utilisateur_id",
            name="uq_sondage_completions_sondage_utilisateur",
        ),
    )
    op.create_index(
        "ix_sondage_completions_sondage",
        "sondage_completions",
        ["sondage_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_sondage_completions_sondage", table_name="sondage_completions")
    op.drop_table("sondage_completions")
    op.drop_index("ix_sondage_reponses_sondage", table_name="sondage_reponses")
    op.drop_table("sondage_reponses")
    with op.batch_alter_table("sondage_groupes") as batch_op:
        batch_op.drop_column("visible_if")

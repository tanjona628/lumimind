"""Persist course audience selection criteria."""

from typing import Sequence, Union

from alembic import op


revision: str = "aa18b9012def"
down_revision: Union[str, Sequence[str], None] = ("b669044ce23d", "r09c0123def4")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE cours ADD COLUMN IF NOT EXISTS date_fin_acces TIMESTAMPTZ NULL")
    op.execute("ALTER TABLE cours ADD COLUMN IF NOT EXISTS duree_quiz_minutes INTEGER NULL")
    op.execute(
        "ALTER TABLE cours ADD COLUMN IF NOT EXISTS assignation_utilisateur_ids JSON NOT NULL DEFAULT '[]'::json"
    )
    op.execute(
        "ALTER TABLE cours ADD COLUMN IF NOT EXISTS assignation_groupe_ids JSON NOT NULL DEFAULT '[]'::json"
    )
    op.execute(
        "ALTER TABLE cours ADD COLUMN IF NOT EXISTS assigner_tous_utilisateurs BOOLEAN NOT NULL DEFAULT false"
    )
    op.execute(
        "ALTER TABLE cours ADD COLUMN IF NOT EXISTS assignation_exclue_ids JSON NOT NULL DEFAULT '[]'::json"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS duree_quiz_minutes")
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS assignation_exclue_ids")
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS assigner_tous_utilisateurs")
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS assignation_groupe_ids")
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS assignation_utilisateur_ids")
    op.execute("ALTER TABLE cours DROP COLUMN IF EXISTS date_fin_acces")
"""Add quiz scheduling, assignment, attempts, and course admin delegation."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "z17f8901ab23"
down_revision: Union[str, Sequence[str], None] = "y16e7890fa12"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("cours") as batch_op:
        batch_op.add_column(sa.Column("administrateur_delegue_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_cours_administrateur_delegue_id_utilisateurs",
            "utilisateurs",
            ["administrateur_delegue_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("quiz") as batch_op:
        batch_op.add_column(sa.Column("date_publication_prevue", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("publie_le", sa.DateTime(timezone=True), nullable=True))
        batch_op.drop_constraint("ck_quiz_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_quiz_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','VALIDE_N1','PLANIFIE','PUBLIE','ARCHIVE')",
        )

    op.create_table(
        "quiz_assignations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("quiz_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=255), nullable=False),
        sa.Column("matricule", sa.String(length=100), nullable=True),
        sa.Column("nom", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(["quiz_id"], ["quiz.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("quiz_id", "utilisateur_id"),
    )

    op.create_table(
        "quiz_tentatives",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("quiz_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=36), nullable=False),
        sa.Column("reponses", sa.JSON(), nullable=False),
        sa.Column("note_sur_20", sa.Numeric(5, 2), nullable=False),
        sa.Column("soumise_le", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["quiz_id"], ["quiz.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["utilisateur_id"], ["utilisateurs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_quiz_tentatives_quiz_utilisateur",
        "quiz_tentatives",
        ["quiz_id", "utilisateur_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_quiz_tentatives_quiz_utilisateur", table_name="quiz_tentatives")
    op.drop_table("quiz_tentatives")
    op.drop_table("quiz_assignations")
    with op.batch_alter_table("quiz") as batch_op:
        batch_op.drop_constraint("ck_quiz_statut", type_="check")
        batch_op.create_check_constraint(
            "ck_quiz_statut",
            "statut IN ('BROUILLON','SOUMIS_N1','PUBLIE','ARCHIVE')",
        )
        batch_op.drop_column("publie_le")
        batch_op.drop_column("date_publication_prevue")
    with op.batch_alter_table("cours") as batch_op:
        batch_op.drop_constraint(
            "fk_cours_administrateur_delegue_id_utilisateurs", type_="foreignkey"
        )
        batch_op.drop_column("administrateur_delegue_id")

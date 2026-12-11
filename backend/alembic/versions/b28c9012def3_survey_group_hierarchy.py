"""Persist survey groups and their ordered questions."""

import json
from typing import Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa


revision: str = "b28c9012def3"
down_revision: Union[str, Sequence[str], None] = "a231ef987654"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sondage_groupes",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("sondage_id", sa.String(length=36), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("ordre", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["sondage_id"], ["sondages.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("sondage_id", "ordre", name="uq_sondage_groupes_ordre"),
    )
    op.create_table(
        "sondage_questions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("groupe_id", sa.String(length=36), nullable=False),
        sa.Column("question_id", sa.String(length=100), nullable=False),
        sa.Column("contenu", sa.JSON(), nullable=False),
        sa.Column("ordre", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["groupe_id"], ["sondage_groupes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("groupe_id", "question_id", name="uq_sondage_questions_id_groupe"),
        sa.UniqueConstraint("groupe_id", "ordre", name="uq_sondage_questions_ordre"),
    )
    op.create_index("ix_sondage_groupes_sondage_id", "sondage_groupes", ["sondage_id"])
    op.create_index("ix_sondage_questions_groupe_id", "sondage_questions", ["groupe_id"])

    bind = op.get_bind()
    groups = sa.table(
        "sondage_groupes",
        sa.column("id", sa.String()),
        sa.column("sondage_id", sa.String()),
        sa.column("titre", sa.String()),
        sa.column("description", sa.Text()),
        sa.column("ordre", sa.Integer()),
    )
    questions = sa.table(
        "sondage_questions",
        sa.column("id", sa.String()),
        sa.column("groupe_id", sa.String()),
        sa.column("question_id", sa.String()),
        sa.column("contenu", sa.JSON()),
        sa.column("ordre", sa.Integer()),
    )

    for survey_id, raw_questions in bind.execute(sa.text("SELECT id, questions FROM sondages")):
        if isinstance(raw_questions, str):
            try:
                raw_questions = json.loads(raw_questions)
            except json.JSONDecodeError:
                raw_questions = []
        if not isinstance(raw_questions, list):
            raw_questions = []

        group_id = str(uuid4())
        bind.execute(
            groups.insert().values(
                id=group_id,
                sondage_id=survey_id,
                titre="Section 1",
                description="",
                ordre=0,
            )
        )
        used_question_ids: set[str] = set()
        for order, question in enumerate(raw_questions):
            if not isinstance(question, dict):
                continue
            question_id = str(question.get("id") or uuid4())
            if len(question_id) > 100 or question_id in used_question_ids:
                question_id = str(uuid4())
            used_question_ids.add(question_id)
            content = {**question, "id": question_id}
            bind.execute(
                questions.insert().values(
                    id=str(uuid4()),
                    groupe_id=group_id,
                    question_id=question_id,
                    contenu=content,
                    ordre=order,
                )
            )


def downgrade() -> None:
    op.drop_index("ix_sondage_questions_groupe_id", table_name="sondage_questions")
    op.drop_index("ix_sondage_groupes_sondage_id", table_name="sondage_groupes")
    op.drop_table("sondage_questions")
    op.drop_table("sondage_groupes")

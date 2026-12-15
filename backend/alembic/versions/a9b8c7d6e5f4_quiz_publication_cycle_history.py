"""Add publication cycles and snapshots for quiz tracking."""

from datetime import datetime, timezone
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a9b8c7d6e5f4"
down_revision: Union[str, Sequence[str], None] = "z17f8901ab23"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _utc(value: datetime | str | None) -> datetime | None:
    if value is None:
        return None
    result = datetime.fromisoformat(value) if isinstance(value, str) else value
    return result.replace(tzinfo=timezone.utc) if result.tzinfo is None else result.astimezone(timezone.utc)


def upgrade() -> None:
    op.create_table(
        "quiz_cycles_publication",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("quiz_id", sa.String(length=36), nullable=False),
        sa.Column("numero", sa.Integer(), nullable=False),
        sa.Column("titre", sa.String(length=255), nullable=False),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("settings", sa.JSON(), nullable=False),
        sa.Column("publie_le", sa.DateTime(timezone=True), nullable=False),
        sa.Column("depublie_le", sa.DateTime(timezone=True), nullable=True),
        sa.Column("historique_incomplet", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.ForeignKeyConstraint(["quiz_id"], ["quiz.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("quiz_id", "numero", name="uq_quiz_cycle_publication_numero"),
    )
    op.create_table(
        "quiz_cycles_publication_assignations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("cycle_publication_id", sa.String(length=36), nullable=False),
        sa.Column("utilisateur_id", sa.String(length=255), nullable=False),
        sa.Column("matricule", sa.String(length=100), nullable=True),
        sa.Column("nom", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(
            ["cycle_publication_id"],
            ["quiz_cycles_publication.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "cycle_publication_id",
            "utilisateur_id",
            name="uq_quiz_cycle_publication_assignation_utilisateur",
        ),
    )

    with op.batch_alter_table("quiz_tentatives") as batch_op:
        batch_op.add_column(sa.Column("cycle_publication_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_quiz_tentatives_cycle_publication",
            "quiz_cycles_publication",
            ["cycle_publication_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index("ix_quiz_tentatives_cycle_publication", ["cycle_publication_id"])

    with op.batch_alter_table("quiz_tentatives_sessions") as batch_op:
        batch_op.add_column(sa.Column("cycle_publication_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_quiz_tentatives_sessions_cycle_publication",
            "quiz_cycles_publication",
            ["cycle_publication_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index(
            "ix_quiz_tentatives_sessions_cycle_publication",
            ["cycle_publication_id"],
        )

    bind = op.get_bind()
    quizzes = sa.table(
        "quiz",
        sa.column("id", sa.String()),
        sa.column("statut", sa.String()),
        sa.column("titre", sa.String()),
        sa.column("questions", sa.JSON()),
        sa.column("settings", sa.JSON()),
        sa.column("publie_le", sa.DateTime(timezone=True)),
    )
    attempts = sa.table(
        "quiz_tentatives",
        sa.column("id", sa.String()),
        sa.column("quiz_id", sa.String()),
        sa.column("soumise_le", sa.DateTime(timezone=True)),
        sa.column("cycle_publication_id", sa.String()),
    )
    sessions = sa.table(
        "quiz_tentatives_sessions",
        sa.column("id", sa.String()),
        sa.column("quiz_id", sa.String()),
        sa.column("demarree_le", sa.DateTime(timezone=True)),
        sa.column("cycle_publication_id", sa.String()),
    )
    assignments = sa.table(
        "quiz_assignations",
        sa.column("quiz_id", sa.String()),
        sa.column("utilisateur_id", sa.String()),
        sa.column("matricule", sa.String()),
        sa.column("nom", sa.String()),
    )
    cycles = sa.table(
        "quiz_cycles_publication",
        sa.column("id", sa.String()),
        sa.column("quiz_id", sa.String()),
        sa.column("numero", sa.Integer()),
        sa.column("titre", sa.String()),
        sa.column("questions", sa.JSON()),
        sa.column("settings", sa.JSON()),
        sa.column("publie_le", sa.DateTime(timezone=True)),
        sa.column("depublie_le", sa.DateTime(timezone=True)),
        sa.column("historique_incomplet", sa.Boolean()),
    )
    cycle_assignments = sa.table(
        "quiz_cycles_publication_assignations",
        sa.column("id", sa.String()),
        sa.column("cycle_publication_id", sa.String()),
        sa.column("utilisateur_id", sa.String()),
        sa.column("matricule", sa.String()),
        sa.column("nom", sa.String()),
    )

    for quiz in bind.execute(sa.select(quizzes)).mappings():
        quiz_attempts = list(
            bind.execute(
                sa.select(attempts)
                .where(attempts.c.quiz_id == quiz["id"])
                .order_by(attempts.c.soumise_le)
            ).mappings()
        )
        quiz_assignments = list(
            bind.execute(
                sa.select(assignments).where(assignments.c.quiz_id == quiz["id"])
            ).mappings()
        )
        quiz_sessions = list(
            bind.execute(
                sa.select(sessions).where(sessions.c.quiz_id == quiz["id"])
            ).mappings()
        )

        def create_cycle(
            number: int,
            published_at: datetime,
            unpublished_at: datetime | None,
            incomplete: bool,
        ) -> str:
            cycle_id = str(uuid.uuid4())
            bind.execute(
                cycles.insert().values(
                    id=cycle_id,
                    quiz_id=quiz["id"],
                    numero=number,
                    titre=quiz["titre"],
                    questions=quiz["questions"] or [],
                    settings=quiz["settings"] or {},
                    publie_le=published_at,
                    depublie_le=unpublished_at,
                    historique_incomplet=incomplete,
                )
            )
            for assignment in quiz_assignments:
                bind.execute(
                    cycle_assignments.insert().values(
                        id=str(uuid.uuid4()),
                        cycle_publication_id=cycle_id,
                        utilisateur_id=assignment["utilisateur_id"],
                        matricule=assignment["matricule"],
                        nom=assignment["nom"],
                    )
                )
            return cycle_id

        current_publication = _utc(quiz["publie_le"])
        if quiz["statut"] == "PUBLIE":
            prior_attempts = [
                attempt
                for attempt in quiz_attempts
                if current_publication is not None
                and _utc(attempt["soumise_le"]) < current_publication
            ]
            if prior_attempts:
                cycle_id = create_cycle(
                    1,
                    _utc(prior_attempts[0]["soumise_le"]),
                    _utc(prior_attempts[-1]["soumise_le"]),
                    True,
                )
                for attempt in prior_attempts:
                    bind.execute(
                        attempts.update()
                        .where(attempts.c.id == attempt["id"])
                        .values(cycle_publication_id=cycle_id)
                    )
                for session in quiz_sessions:
                    if current_publication is not None and _utc(session["demarree_le"]) < current_publication:
                        bind.execute(
                            sessions.update()
                            .where(sessions.c.id == session["id"])
                            .values(cycle_publication_id=cycle_id)
                        )

            active_cycle_id = create_cycle(
                2 if prior_attempts else 1,
                current_publication
                or (_utc(quiz_attempts[0]["soumise_le"]) if quiz_attempts else datetime.now(timezone.utc)),
                None,
                current_publication is None,
            )
            for attempt in quiz_attempts:
                if current_publication is None or _utc(attempt["soumise_le"]) >= current_publication:
                    bind.execute(
                        attempts.update()
                        .where(attempts.c.id == attempt["id"])
                        .values(cycle_publication_id=active_cycle_id)
                    )
            for session in quiz_sessions:
                if current_publication is None or _utc(session["demarree_le"]) >= current_publication:
                    bind.execute(
                        sessions.update()
                        .where(sessions.c.id == session["id"])
                        .values(cycle_publication_id=active_cycle_id)
                    )
        elif quiz_attempts:
            legacy_cycle_id = create_cycle(
                1,
                _utc(quiz_attempts[0]["soumise_le"]),
                _utc(quiz_attempts[-1]["soumise_le"]),
                True,
            )
            for attempt in quiz_attempts:
                bind.execute(
                    attempts.update()
                    .where(attempts.c.id == attempt["id"])
                    .values(cycle_publication_id=legacy_cycle_id)
                )
            start = _utc(quiz_attempts[0]["soumise_le"])
            end = _utc(quiz_attempts[-1]["soumise_le"])
            for session in quiz_sessions:
                started_at = _utc(session["demarree_le"])
                if start <= started_at <= end:
                    bind.execute(
                        sessions.update()
                        .where(sessions.c.id == session["id"])
                        .values(cycle_publication_id=legacy_cycle_id)
                    )


def downgrade() -> None:
    with op.batch_alter_table("quiz_tentatives_sessions") as batch_op:
        batch_op.drop_index("ix_quiz_tentatives_sessions_cycle_publication")
        batch_op.drop_constraint(
            "fk_quiz_tentatives_sessions_cycle_publication",
            type_="foreignkey",
        )
        batch_op.drop_column("cycle_publication_id")

    with op.batch_alter_table("quiz_tentatives") as batch_op:
        batch_op.drop_index("ix_quiz_tentatives_cycle_publication")
        batch_op.drop_constraint(
            "fk_quiz_tentatives_cycle_publication",
            type_="foreignkey",
        )
        batch_op.drop_column("cycle_publication_id")

    op.drop_table("quiz_cycles_publication_assignations")
    op.drop_table("quiz_cycles_publication")

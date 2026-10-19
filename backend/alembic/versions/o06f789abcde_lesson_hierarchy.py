"""Add hierarchical lesson parents and PDF page anchors."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "o06f789abcde"
down_revision: Union[str, None] = "n05f6789abcd"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "page_pdf" not in {column["name"] for column in inspector.get_columns("modules_cours")}:
        op.add_column("modules_cours", sa.Column("page_pdf", sa.Integer(), nullable=True))

    lesson_columns = {column["name"] for column in inspector.get_columns("lecons")}
    unique_constraint = next(
        (
            constraint
            for constraint in inspector.get_unique_constraints("lecons")
            if constraint["column_names"] in (["module_id", "ordre"], ["cours_id", "ordre"])
        ),
        None,
    )
    constraint_name = None
    if unique_constraint:
        constraint_name = unique_constraint["name"] or (
            f"uq_lecons_{'_'.join(unique_constraint['column_names'])}"
        )
    has_parent_foreign_key = any(
        foreign_key["constrained_columns"] == ["parent_id"]
        and foreign_key["referred_table"] == "lecons"
        for foreign_key in inspector.get_foreign_keys("lecons")
    )
    index_names = {index["name"] for index in inspector.get_indexes("lecons")}
    with op.batch_alter_table(
        "lecons",
        naming_convention={
            "uq": "uq_%(table_name)s_%(column_0_name)s_%(column_1_name)s"
        },
    ) as batch_op:
        if constraint_name:
            batch_op.drop_constraint(constraint_name, type_="unique")
        if "parent_id" not in lesson_columns:
            batch_op.add_column(sa.Column("parent_id", sa.String(length=36), nullable=True))
        if "page_pdf" not in lesson_columns:
            batch_op.add_column(sa.Column("page_pdf", sa.Integer(), nullable=True))
        if not has_parent_foreign_key:
            batch_op.create_foreign_key(
                "fk_lecons_parent_id_lecons",
                "lecons",
                ["parent_id"],
                ["id"],
                ondelete="CASCADE",
            )
        if "ix_lecons_parent_id" not in index_names:
            batch_op.create_index("ix_lecons_parent_id", ["parent_id"], unique=False)

    indexes = {index["name"] for index in sa.inspect(op.get_bind()).get_indexes("lecons")}
    if "uq_lecons_module_ordre" not in indexes:
        op.create_index(
            "uq_lecons_module_ordre",
            "lecons",
            ["module_id", "ordre"],
            unique=True,
            postgresql_where=sa.text("module_id IS NOT NULL AND parent_id IS NULL"),
            sqlite_where=sa.text("module_id IS NOT NULL AND parent_id IS NULL"),
        )
    if "uq_lecons_parent_ordre" not in indexes:
        op.create_index(
            "uq_lecons_parent_ordre",
            "lecons",
            ["parent_id", "ordre"],
            unique=True,
            postgresql_where=sa.text("parent_id IS NOT NULL"),
            sqlite_where=sa.text("parent_id IS NOT NULL"),
        )


def downgrade() -> None:
    op.drop_index("uq_lecons_parent_ordre", table_name="lecons")
    op.drop_index("uq_lecons_module_ordre", table_name="lecons")
    with op.batch_alter_table("lecons") as batch_op:
        batch_op.drop_index("ix_lecons_parent_id")
        batch_op.drop_constraint("fk_lecons_parent_id_lecons", type_="foreignkey")
        batch_op.drop_column("page_pdf")
        batch_op.drop_column("parent_id")
        batch_op.create_unique_constraint("uq_lecons_module_ordre", ["module_id", "ordre"])
    op.drop_column("modules_cours", "page_pdf")
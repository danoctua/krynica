"""prefix indexes on lemmas for fast autocomplete

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

STATEMENTS = [
    "CREATE INDEX lemmas_norm_prefix ON lemmas (lemma_normalized text_pattern_ops, lang)",
    "CREATE INDEX lemmas_loose_prefix ON lemmas "
    "(translate(lemma_normalized, 'ё', 'е') text_pattern_ops, lang)",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for index in ("lemmas_loose_prefix", "lemmas_norm_prefix"):
        op.execute(f"DROP INDEX IF EXISTS {index}")

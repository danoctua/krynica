"""Add corpus_cache table for bnkorpus.info caching

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS corpus_cache (
            normalized_word text NOT NULL,
            subcorpuses_key text NOT NULL,
            found boolean NOT NULL DEFAULT false,
            response_json jsonb NOT NULL,
            fetched_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz NOT NULL,
            PRIMARY KEY (normalized_word, subcorpuses_key)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS corpus_cache_expires_idx ON corpus_cache (expires_at)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS corpus_cache")

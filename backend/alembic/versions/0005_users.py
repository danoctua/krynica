"""users table for Telegram authentication and persistent paid credits

None of these tables is touched by the ETL swap, so they survive dictionary reloads.

Revision ID: 0005
Revises: 0004
"""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE users (
      telegram_user_id bigint      PRIMARY KEY,
      username         text        NOT NULL DEFAULT '',
      first_name       text        NOT NULL DEFAULT '',
      photo_url        text        NOT NULL DEFAULT '',
      paid_credits     integer     NOT NULL DEFAULT 0 CHECK (paid_credits >= 0),
      created_at       timestamptz NOT NULL DEFAULT now(),
      last_seen_at     timestamptz NOT NULL DEFAULT now()
    )
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS users")

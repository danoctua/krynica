"""referral codes and Telegram user AI grants

None of these tables is touched by the ETL swap, so they survive dictionary reloads.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE referral_codes (
      code          text        PRIMARY KEY,
      label         text        NOT NULL DEFAULT '',
      extra_credits integer     NOT NULL DEFAULT 10 CHECK (extra_credits BETWEEN 1 AND 10000),
      enabled       boolean     NOT NULL DEFAULT true,
      created_at    timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE telegram_grants (
      telegram_user_id bigint      PRIMARY KEY,
      label            text        NOT NULL DEFAULT '',
      extra_credits    integer     NOT NULL DEFAULT 10 CHECK (extra_credits BETWEEN 1 AND 10000),
      enabled          boolean     NOT NULL DEFAULT true,
      created_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in ("telegram_grants", "referral_codes"):
        op.execute(f"DROP TABLE IF EXISTS {table}")

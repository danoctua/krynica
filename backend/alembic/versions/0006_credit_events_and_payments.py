"""credit_events ledger and star_payments table for Telegram Stars

None of these tables is touched by the ETL swap, so they survive dictionary reloads.

Revision ID: 0006
Revises: 0005
"""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE credit_events (
      id               bigserial   PRIMARY KEY,
      subject          text        NOT NULL,
      telegram_user_id bigint,
      kind             text        NOT NULL,
      bucket           text        NOT NULL,
      delta            integer     NOT NULL,
      action           text        NOT NULL DEFAULT '',
      ref              text        NOT NULL DEFAULT '',
      created_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX credit_events_subject_idx ON credit_events (subject, created_at DESC)",
    "CREATE INDEX credit_events_tg_idx ON credit_events (telegram_user_id, created_at DESC) "
    "WHERE telegram_user_id IS NOT NULL",
    """
    CREATE TABLE star_payments (
      id                         uuid        PRIMARY KEY,
      telegram_user_id           bigint      NOT NULL,
      pack_id                    text        NOT NULL,
      payload                    text        NOT NULL UNIQUE,
      credits_amount             integer     NOT NULL CHECK (credits_amount > 0),
      stars_amount               integer     NOT NULL CHECK (stars_amount > 0),
      status                     text        NOT NULL DEFAULT 'pending',
      telegram_payment_charge_id text        UNIQUE,
      created_at                 timestamptz NOT NULL DEFAULT now(),
      paid_at                    timestamptz
    )
    """,
    "CREATE INDEX star_payments_tg_idx ON star_payments (telegram_user_id, created_at DESC)",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in ("star_payments", "credit_events"):
        op.execute(f"DROP TABLE IF EXISTS {table}")

"""word of the day, popular searches, weekly AI credits

None of these tables is touched by the ETL swap, so they survive dictionary reloads.

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE word_of_day (
      day       date        PRIMARY KEY,
      key       text        NOT NULL,
      picked_at timestamptz NOT NULL DEFAULT now()
    )
    """,
    # One row per visitor, word and day: a visitor counts once per word per day.
    """
    CREATE TABLE search_hits (
      day     date NOT NULL,
      key     text NOT NULL,
      lang    text NOT NULL CHECK (lang IN ('be','ru')),
      visitor text NOT NULL,
      PRIMARY KEY (day, key, lang, visitor)
    )
    """,
    "CREATE INDEX search_hits_day ON search_hits (day)",
    # Words kept off the popular list; edited by hand.
    """
    CREATE TABLE hidden_words (
      key  text NOT NULL,
      lang text NOT NULL CHECK (lang IN ('be','ru')),
      PRIMARY KEY (key, lang)
    )
    """,
    # `subject` is ip:<hash> for now, user:<id> once accounts exist.
    """
    CREATE TABLE ai_credits (
      subject text NOT NULL,
      week    date NOT NULL,
      used    integer NOT NULL DEFAULT 0 CHECK (used >= 0),
      PRIMARY KEY (subject, week)
    )
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in ("ai_credits", "hidden_words", "search_hits", "word_of_day"):
        op.execute(f"DROP TABLE IF EXISTS {table}")

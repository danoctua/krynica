"""initial schema (ARCHITECTURE §5)

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

STATEMENTS = [
    "CREATE EXTENSION IF NOT EXISTS pg_trgm",
    """
    CREATE TABLE sources (
      id       text PRIMARY KEY,
      title    text NOT NULL,
      short    text NOT NULL,
      category text NOT NULL
        CHECK (category IN ('official','classical','ru_be','historical','dialect')),
      license  text,
      url      text
    )
    """,
    """
    CREATE TABLE lemmas (
      id               bigserial PRIMARY KEY,
      lemma_display    text NOT NULL,
      lemma_normalized text NOT NULL,
      lang             text NOT NULL CHECK (lang IN ('be','ru')),
      pos              text,
      in_official      boolean NOT NULL DEFAULT false,
      official_legacy  boolean NOT NULL DEFAULT false,
      in_classical     boolean NOT NULL DEFAULT false,
      sources_json     jsonb NOT NULL DEFAULT '[]'
    )
    """,
    "CREATE INDEX lemmas_norm ON lemmas (lemma_normalized, lang)",
    "CREATE INDEX lemmas_norm_trgm ON lemmas USING gin (lemma_normalized gin_trgm_ops)",
    "CREATE INDEX lemmas_loose ON lemmas (translate(lemma_normalized, 'ё', 'е'), lang)",
    """
    CREATE TABLE wordforms (
      form_normalized text   NOT NULL,
      lemma_id        bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
      standard        text   NOT NULL
        CHECK (standard IN ('official','classical','nonstandard')),
      tag             text,
      PRIMARY KEY (form_normalized, lemma_id, standard)
    )
    """,
    "CREATE INDEX wordforms_loose ON wordforms (translate(form_normalized, 'ё', 'е'))",
    "CREATE INDEX wordforms_trgm ON wordforms USING gin (form_normalized gin_trgm_ops)",
    "CREATE INDEX wordforms_lemma ON wordforms (lemma_id)",
    """
    CREATE TABLE lemma_links (
      official_lemma_id  bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
      classical_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
      method             text   NOT NULL DEFAULT 'taraskevizer',
      PRIMARY KEY (official_lemma_id, classical_lemma_id)
    )
    """,
    "CREATE INDEX lemma_links_rev ON lemma_links (classical_lemma_id)",
    """
    CREATE TABLE translations (
      ru_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
      be_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
      source_id   text   NOT NULL REFERENCES sources(id),
      rank        smallint NOT NULL,
      PRIMARY KEY (ru_lemma_id, be_lemma_id, source_id)
    )
    """,
    "CREATE INDEX translations_be ON translations (be_lemma_id)",
    """
    CREATE TABLE ai_cache (
      normalized_word text        NOT NULL,
      prompt_version  text        NOT NULL,
      model           text        NOT NULL,
      response_json   jsonb       NOT NULL,
      created_at      timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (normalized_word, prompt_version)
    )
    """,
    """
    CREATE TABLE ai_rate (
      bucket text PRIMARY KEY,
      count  int  NOT NULL DEFAULT 0
    )
    """,
    "CREATE TABLE dataset_meta (key text PRIMARY KEY, value text NOT NULL)",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in (
        "dataset_meta",
        "ai_rate",
        "ai_cache",
        "translations",
        "lemma_links",
        "wordforms",
        "lemmas",
        "sources",
    ):
        op.execute(f"DROP TABLE IF EXISTS {table}")

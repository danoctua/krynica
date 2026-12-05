"""Add stressed display form column to wordforms

Revision ID: 0007
Revises: 0006
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE wordforms ADD COLUMN IF NOT EXISTS form_display text")


def downgrade() -> None:
    op.execute("ALTER TABLE wordforms DROP COLUMN IF EXISTS form_display")

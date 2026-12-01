"""callback requests on support tickets, company contact phone

Revision ID: 4b8e2d61a7f3
Revises: 9c5670c52ffb
Create Date: 2026-12-02 22:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '4b8e2d61a7f3'
down_revision: str | None = '9c5670c52ffb'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TYPE ticket_category ADD VALUE IF NOT EXISTS 'callback'")
    op.alter_column('support_tickets', 'user_id', existing_type=sa.Integer(), nullable=True)
    op.add_column('support_tickets', sa.Column('contact_name', sa.String(length=120), nullable=True))
    op.add_column('support_tickets', sa.Column('phone', sa.String(length=20), nullable=True))
    op.add_column('support_tickets', sa.Column('preferred_language', sa.String(length=2), nullable=True))
    op.add_column('support_tickets', sa.Column('preferred_time', sa.String(length=60), nullable=True))
    op.add_column('companies', sa.Column('contact_phone', sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column('companies', 'contact_phone')
    op.execute("DELETE FROM support_tickets WHERE category = 'callback' OR user_id IS NULL")
    op.drop_column('support_tickets', 'preferred_time')
    op.drop_column('support_tickets', 'preferred_language')
    op.drop_column('support_tickets', 'phone')
    op.drop_column('support_tickets', 'contact_name')
    op.alter_column('support_tickets', 'user_id', existing_type=sa.Integer(), nullable=False)
    # PostgreSQL cannot drop an enum value: rebuild the type without 'callback'.
    op.execute("ALTER TYPE ticket_category RENAME TO ticket_category_old")
    op.execute("CREATE TYPE ticket_category AS ENUM ('account', 'listing', 'deal', 'bug', 'other')")
    op.execute("ALTER TABLE support_tickets ALTER COLUMN category TYPE ticket_category USING category::text::ticket_category")
    op.execute("DROP TYPE ticket_category_old")

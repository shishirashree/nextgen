"""listing extraction link

Revision ID: 5e1a9c3d7b20
Revises: 3cbdfa7a157c
Create Date: 2026-12-02 00:10:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '5e1a9c3d7b20'
down_revision: str | None = '3cbdfa7a157c'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('listings', sa.Column('extraction_id', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_listings_extraction_id'), 'listings', ['extraction_id'], unique=False)
    op.create_foreign_key(
        op.f('fk_listings_extraction_id_extractions'), 'listings', 'extractions', ['extraction_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    op.drop_constraint(op.f('fk_listings_extraction_id_extractions'), 'listings', type_='foreignkey')
    op.drop_index(op.f('ix_listings_extraction_id'), table_name='listings')
    op.drop_column('listings', 'extraction_id')

"""reuse pathways, cluster pooling, producer scale, enquiry groups, seasonal listings

Revision ID: 9c5670c52ffb
Revises: e7a3b9d4c215
Create Date: 2026-12-02 20:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = '9c5670c52ffb'
down_revision: str | None = 'e7a3b9d4c215'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PRODUCER_SCALE = postgresql.ENUM('enterprise', 'sme', 'micro_rural', name='producer_scale')


def upgrade() -> None:
    op.create_table(
        'reuse_pathways',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('material_category', sa.String(length=120), nullable=False),
        sa.Column('use_case', sa.Text(), nullable=False),
        sa.Column('receiving_industry', sa.String(length=160), nullable=False),
        sa.Column('reference_url', sa.Text(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_reuse_pathways')),
        sa.UniqueConstraint('material_category', 'use_case', 'receiving_industry', 'reference_url', name='uq_reuse_pathways_row'),
    )
    op.create_index(op.f('ix_reuse_pathways_material_category'), 'reuse_pathways', ['material_category'], unique=False)

    PRODUCER_SCALE.create(op.get_bind(), checkfirst=True)
    op.add_column('companies', sa.Column('producer_scale', PRODUCER_SCALE, server_default='enterprise', nullable=False))

    op.add_column('enquiries', sa.Column('group_id', sa.String(length=32), nullable=True))
    op.create_index(op.f('ix_enquiries_group_id'), 'enquiries', ['group_id'], unique=False)

    op.add_column('listings', sa.Column('allow_cluster_pooling', sa.Boolean(), server_default='true', nullable=False))
    op.add_column('listings', sa.Column('available_months', sa.ARRAY(sa.SmallInteger()), nullable=True))
    op.add_column('listings', sa.Column('photo_path', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('listings', 'photo_path')
    op.drop_column('listings', 'available_months')
    op.drop_column('listings', 'allow_cluster_pooling')
    op.drop_index(op.f('ix_enquiries_group_id'), table_name='enquiries')
    op.drop_column('enquiries', 'group_id')
    op.drop_column('companies', 'producer_scale')
    PRODUCER_SCALE.drop(op.get_bind(), checkfirst=True)
    op.drop_index(op.f('ix_reuse_pathways_material_category'), table_name='reuse_pathways')
    op.drop_table('reuse_pathways')

"""requirement material name and extraction link

Revision ID: 8b2f4e6a1c93
Revises: 5e1a9c3d7b20
Create Date: 2026-12-02 01:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '8b2f4e6a1c93'
down_revision: str | None = '5e1a9c3d7b20'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('requirements', sa.Column('material_name', sa.String(length=160), nullable=True))
    op.add_column('requirements', sa.Column('extraction_id', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_requirements_extraction_id'), 'requirements', ['extraction_id'], unique=False)
    op.create_foreign_key(
        op.f('fk_requirements_extraction_id_extractions'), 'requirements', 'extractions', ['extraction_id'], ['id'], ondelete='SET NULL'
    )


def downgrade() -> None:
    op.drop_constraint(op.f('fk_requirements_extraction_id_extractions'), 'requirements', type_='foreignkey')
    op.drop_index(op.f('ix_requirements_extraction_id'), table_name='requirements')
    op.drop_column('requirements', 'extraction_id')
    op.drop_column('requirements', 'material_name')

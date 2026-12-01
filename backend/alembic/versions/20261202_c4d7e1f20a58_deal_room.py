"""deal room: system messages, attachment names, read markers, quote and meeting times, deal timestamps

Revision ID: c4d7e1f20a58
Revises: 8b2f4e6a1c93
Create Date: 2026-12-02 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'c4d7e1f20a58'
down_revision: str | None = '8b2f4e6a1c93'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('messages', sa.Column('is_system', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('messages', sa.Column('attachment_name', sa.String(length=255), nullable=True))

    op.create_table(
        'enquiry_reads',
        sa.Column('enquiry_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('last_read_message_id', sa.Integer(), server_default='0', nullable=False),
        sa.ForeignKeyConstraint(['enquiry_id'], ['enquiries.id'], name=op.f('fk_enquiry_reads_enquiry_id_enquiries'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_enquiry_reads_user_id_users'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('enquiry_id', 'user_id', name=op.f('pk_enquiry_reads')),
    )

    op.add_column('quotes', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))

    op.add_column('meetings', sa.Column('duration_minutes', sa.Integer(), server_default='30', nullable=False))
    op.add_column('meetings', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.create_check_constraint(op.f('ck_meetings_duration_range'), 'meetings', 'duration_minutes BETWEEN 15 AND 240')

    op.add_column('deals', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))
    op.add_column('deals', sa.Column('agreed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('deals', sa.Column('delivered_at', sa.DateTime(timezone=True), nullable=True))

    op.add_column('ratings', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False))


def downgrade() -> None:
    op.drop_column('ratings', 'created_at')
    op.drop_column('deals', 'delivered_at')
    op.drop_column('deals', 'agreed_at')
    op.drop_column('deals', 'created_at')
    op.drop_constraint(op.f('ck_meetings_duration_range'), 'meetings', type_='check')
    op.drop_column('meetings', 'created_at')
    op.drop_column('meetings', 'duration_minutes')
    op.drop_column('quotes', 'created_at')
    op.drop_table('enquiry_reads')
    op.drop_column('messages', 'attachment_name')
    op.drop_column('messages', 'is_system')

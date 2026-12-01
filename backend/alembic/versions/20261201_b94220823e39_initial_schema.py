"""initial schema: PostGIS + all SymbioMatch tables

Revision ID: b94220823e39
Revises: 
Create Date: 2026-12-01 23:02:54.383303

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geography
from sqlalchemy.dialects import postgresql

revision: str = 'b94220823e39'
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.create_table('companies',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('industry', sa.String(length=160), nullable=True),
    sa.Column('city', sa.String(length=120), nullable=True),
    sa.Column('spcb_authorised', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('claimed', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('trust_score', sa.Float(), nullable=True),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_companies'))
    )
    op.create_index(op.f('ix_companies_city'), 'companies', ['city'], unique=False)
    op.create_index(op.f('ix_companies_name'), 'companies', ['name'], unique=False)
    op.create_table('data_sources',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('source_type', sa.Enum('BRSR', 'SDS', 'EC_REPORT', 'KSPCB', 'COMPANY', name='source_type'), nullable=False),
    sa.Column('source_url', sa.Text(), nullable=False),
    sa.Column('source_year', sa.Integer(), nullable=True),
    sa.Column('notes', sa.Text(), nullable=True),
    sa.CheckConstraint('source_year BETWEEN 1990 AND 2100', name=op.f('ck_data_sources_source_year_range')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_data_sources'))
    )
    op.create_table('extractions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('document_path', sa.Text(), nullable=False),
    sa.Column('doc_type', sa.String(length=60), nullable=False),
    sa.Column('fields', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('source_snippets', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('reviewed', sa.Boolean(), server_default='false', nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_extractions'))
    )
    op.create_table('materials',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('category', sa.String(length=120), nullable=False),
    sa.Column('is_hazardous', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('aliases', sa.ARRAY(sa.Text()), server_default='{}', nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_materials')),
    sa.UniqueConstraint('name', name=op.f('uq_materials_name'))
    )
    op.create_index('ix_materials_aliases_gin', 'materials', ['aliases'], unique=False, postgresql_using='gin')
    op.create_index(op.f('ix_materials_category'), 'materials', ['category'], unique=False)
    op.create_geospatial_table('facilities',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('company_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('address', sa.Text(), nullable=True),
    sa.Column('city', sa.String(length=120), nullable=True),
    sa.Column('location', Geography(geometry_type='POINT', srid=4326, dimension=2, spatial_index=False, from_text='ST_GeogFromText', name='geography'), nullable=True),
    sa.ForeignKeyConstraint(['company_id'], ['companies.id'], name=op.f('fk_facilities_company_id_companies'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_facilities'))
    )
    op.create_index(op.f('ix_facilities_city'), 'facilities', ['city'], unique=False)
    op.create_index(op.f('ix_facilities_company_id'), 'facilities', ['company_id'], unique=False)
    op.create_geospatial_index('ix_facilities_location_gist', 'facilities', ['location'], unique=False, postgresql_using='gist', postgresql_ops={})
    op.create_table('users',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('email', sa.String(length=255), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=False),
    sa.Column('role', sa.Enum('supplier', 'buyer', 'admin', name='user_role'), nullable=False),
    sa.Column('company_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['company_id'], ['companies.id'], name=op.f('fk_users_company_id_companies'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
    sa.UniqueConstraint('email', name=op.f('uq_users_email'))
    )
    op.create_index(op.f('ix_users_company_id'), 'users', ['company_id'], unique=False)
    op.create_table('listings',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('facility_id', sa.Integer(), nullable=False),
    sa.Column('material_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=255), nullable=False),
    sa.Column('quantity_tonnes_per_month', sa.Numeric(precision=14, scale=3), nullable=True),
    sa.Column('price_per_tonne', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('composition', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('properties', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('is_hazardous', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('status', sa.Enum('unclaimed_public', 'draft', 'active', 'closed', name='listing_status'), server_default='draft', nullable=False),
    sa.Column('data_source_id', sa.Integer(), nullable=True),
    sa.Column('document_path', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('price_per_tonne IS NULL OR price_per_tonne >= 0', name=op.f('ck_listings_price_non_negative')),
    sa.CheckConstraint('quantity_tonnes_per_month IS NULL OR quantity_tonnes_per_month >= 0', name=op.f('ck_listings_quantity_non_negative')),
    sa.ForeignKeyConstraint(['data_source_id'], ['data_sources.id'], name=op.f('fk_listings_data_source_id_data_sources'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['facility_id'], ['facilities.id'], name=op.f('fk_listings_facility_id_facilities'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['material_id'], ['materials.id'], name=op.f('fk_listings_material_id_materials')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_listings'))
    )
    op.create_index(op.f('ix_listings_data_source_id'), 'listings', ['data_source_id'], unique=False)
    op.create_index(op.f('ix_listings_facility_id'), 'listings', ['facility_id'], unique=False)
    op.create_index(op.f('ix_listings_material_id'), 'listings', ['material_id'], unique=False)
    op.create_index(op.f('ix_listings_status'), 'listings', ['status'], unique=False)
    op.create_table('requirements',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('facility_id', sa.Integer(), nullable=False),
    sa.Column('material_id', sa.Integer(), nullable=True),
    sa.Column('category', sa.String(length=120), nullable=False),
    sa.Column('quantity_tonnes_per_month', sa.Numeric(precision=14, scale=3), nullable=False),
    sa.Column('max_price_per_tonne', sa.Numeric(precision=12, scale=2), nullable=True),
    sa.Column('max_distance_km', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('spec', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('status', sa.Enum('open', 'closed', name='requirement_status'), server_default='open', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('max_distance_km > 0', name=op.f('ck_requirements_distance_positive')),
    sa.CheckConstraint('max_price_per_tonne IS NULL OR max_price_per_tonne >= 0', name=op.f('ck_requirements_price_non_negative')),
    sa.CheckConstraint('quantity_tonnes_per_month > 0', name=op.f('ck_requirements_quantity_positive')),
    sa.ForeignKeyConstraint(['facility_id'], ['facilities.id'], name=op.f('fk_requirements_facility_id_facilities'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['material_id'], ['materials.id'], name=op.f('fk_requirements_material_id_materials')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_requirements'))
    )
    op.create_index(op.f('ix_requirements_category'), 'requirements', ['category'], unique=False)
    op.create_index(op.f('ix_requirements_facility_id'), 'requirements', ['facility_id'], unique=False)
    op.create_index(op.f('ix_requirements_material_id'), 'requirements', ['material_id'], unique=False)
    op.create_index(op.f('ix_requirements_status'), 'requirements', ['status'], unique=False)
    op.create_table('alerts',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('listing_id', sa.Integer(), nullable=False),
    sa.Column('requirement_id', sa.Integer(), nullable=False),
    sa.Column('seen', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['listing_id'], ['listings.id'], name=op.f('fk_alerts_listing_id_listings'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['requirement_id'], ['requirements.id'], name=op.f('fk_alerts_requirement_id_requirements'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_alerts_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_alerts'))
    )
    op.create_index(op.f('ix_alerts_listing_id'), 'alerts', ['listing_id'], unique=False)
    op.create_index(op.f('ix_alerts_requirement_id'), 'alerts', ['requirement_id'], unique=False)
    op.create_index('ix_alerts_user_seen', 'alerts', ['user_id', 'seen'], unique=False)
    op.create_table('enquiries',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('listing_id', sa.Integer(), nullable=False),
    sa.Column('requirement_id', sa.Integer(), nullable=True),
    sa.Column('buyer_company_id', sa.Integer(), nullable=False),
    sa.Column('supplier_company_id', sa.Integer(), nullable=False),
    sa.Column('status', sa.Enum('enquiry', 'quote', 'sample_test', 'terms_agreed', 'delivered', 'cancelled', name='enquiry_status'), server_default='enquiry', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['buyer_company_id'], ['companies.id'], name=op.f('fk_enquiries_buyer_company_id_companies'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['listing_id'], ['listings.id'], name=op.f('fk_enquiries_listing_id_listings'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['requirement_id'], ['requirements.id'], name=op.f('fk_enquiries_requirement_id_requirements'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['supplier_company_id'], ['companies.id'], name=op.f('fk_enquiries_supplier_company_id_companies'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_enquiries'))
    )
    op.create_index(op.f('ix_enquiries_buyer_company_id'), 'enquiries', ['buyer_company_id'], unique=False)
    op.create_index(op.f('ix_enquiries_listing_id'), 'enquiries', ['listing_id'], unique=False)
    op.create_index(op.f('ix_enquiries_requirement_id'), 'enquiries', ['requirement_id'], unique=False)
    op.create_index(op.f('ix_enquiries_status'), 'enquiries', ['status'], unique=False)
    op.create_index(op.f('ix_enquiries_supplier_company_id'), 'enquiries', ['supplier_company_id'], unique=False)
    op.create_table('deals',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('enquiry_id', sa.Integer(), nullable=False),
    sa.Column('summary', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('buyer_accepted', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('supplier_accepted', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('deal_value', sa.Numeric(precision=14, scale=2), nullable=True),
    sa.Column('platform_fee', sa.Numeric(precision=14, scale=2), nullable=True),
    sa.Column('status', sa.Enum('draft', 'agreed', 'completed', 'cancelled', name='deal_status'), server_default='draft', nullable=False),
    sa.CheckConstraint('deal_value IS NULL OR deal_value >= 0', name=op.f('ck_deals_value_non_negative')),
    sa.CheckConstraint('platform_fee IS NULL OR platform_fee >= 0', name=op.f('ck_deals_fee_non_negative')),
    sa.ForeignKeyConstraint(['enquiry_id'], ['enquiries.id'], name=op.f('fk_deals_enquiry_id_enquiries'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_deals')),
    sa.UniqueConstraint('enquiry_id', name=op.f('uq_deals_enquiry_id'))
    )
    op.create_index(op.f('ix_deals_status'), 'deals', ['status'], unique=False)
    op.create_table('meetings',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('enquiry_id', sa.Integer(), nullable=False),
    sa.Column('scheduled_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('room_name', sa.String(length=200), nullable=False),
    sa.Column('created_by', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_meetings_created_by_users'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['enquiry_id'], ['enquiries.id'], name=op.f('fk_meetings_enquiry_id_enquiries'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_meetings')),
    sa.UniqueConstraint('room_name', name=op.f('uq_meetings_room_name'))
    )
    op.create_index(op.f('ix_meetings_enquiry_id'), 'meetings', ['enquiry_id'], unique=False)
    op.create_table('messages',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('enquiry_id', sa.Integer(), nullable=False),
    sa.Column('sender_user_id', sa.Integer(), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('attachment_path', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['enquiry_id'], ['enquiries.id'], name=op.f('fk_messages_enquiry_id_enquiries'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['sender_user_id'], ['users.id'], name=op.f('fk_messages_sender_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_messages'))
    )
    op.create_index('ix_messages_enquiry_created', 'messages', ['enquiry_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_messages_sender_user_id'), 'messages', ['sender_user_id'], unique=False)
    op.create_table('quotes',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('enquiry_id', sa.Integer(), nullable=False),
    sa.Column('price_per_tonne', sa.Numeric(precision=12, scale=2), nullable=False),
    sa.Column('quantity_tonnes', sa.Numeric(precision=14, scale=3), nullable=False),
    sa.Column('freight_by', sa.Enum('buyer', 'supplier', name='freight_by'), nullable=False),
    sa.Column('valid_until', sa.Date(), nullable=False),
    sa.Column('status', sa.Enum('sent', 'accepted', 'rejected', name='quote_status'), server_default='sent', nullable=False),
    sa.CheckConstraint('price_per_tonne >= 0', name=op.f('ck_quotes_price_non_negative')),
    sa.CheckConstraint('quantity_tonnes > 0', name=op.f('ck_quotes_quantity_positive')),
    sa.ForeignKeyConstraint(['enquiry_id'], ['enquiries.id'], name=op.f('fk_quotes_enquiry_id_enquiries'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_quotes'))
    )
    op.create_index(op.f('ix_quotes_enquiry_id'), 'quotes', ['enquiry_id'], unique=False)
    op.create_table('ratings',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('deal_id', sa.Integer(), nullable=False),
    sa.Column('from_company_id', sa.Integer(), nullable=False),
    sa.Column('to_company_id', sa.Integer(), nullable=False),
    sa.Column('quality', sa.Integer(), nullable=False),
    sa.Column('timeliness', sa.Integer(), nullable=False),
    sa.Column('communication', sa.Integer(), nullable=False),
    sa.Column('comment', sa.Text(), nullable=True),
    sa.CheckConstraint('communication BETWEEN 1 AND 5', name=op.f('ck_ratings_communication_1_5')),
    sa.CheckConstraint('from_company_id <> to_company_id', name=op.f('ck_ratings_not_self')),
    sa.CheckConstraint('quality BETWEEN 1 AND 5', name=op.f('ck_ratings_quality_1_5')),
    sa.CheckConstraint('timeliness BETWEEN 1 AND 5', name=op.f('ck_ratings_timeliness_1_5')),
    sa.ForeignKeyConstraint(['deal_id'], ['deals.id'], name=op.f('fk_ratings_deal_id_deals'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['from_company_id'], ['companies.id'], name=op.f('fk_ratings_from_company_id_companies'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['to_company_id'], ['companies.id'], name=op.f('fk_ratings_to_company_id_companies'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ratings')),
    sa.UniqueConstraint('deal_id', 'from_company_id', name='uq_ratings_deal_from_company')
    )
    op.create_index(op.f('ix_ratings_to_company_id'), 'ratings', ['to_company_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_ratings_to_company_id'), table_name='ratings')
    op.drop_table('ratings')
    op.drop_index(op.f('ix_quotes_enquiry_id'), table_name='quotes')
    op.drop_table('quotes')
    op.drop_index(op.f('ix_messages_sender_user_id'), table_name='messages')
    op.drop_index('ix_messages_enquiry_created', table_name='messages')
    op.drop_table('messages')
    op.drop_index(op.f('ix_meetings_enquiry_id'), table_name='meetings')
    op.drop_table('meetings')
    op.drop_index(op.f('ix_deals_status'), table_name='deals')
    op.drop_table('deals')
    op.drop_index(op.f('ix_enquiries_supplier_company_id'), table_name='enquiries')
    op.drop_index(op.f('ix_enquiries_status'), table_name='enquiries')
    op.drop_index(op.f('ix_enquiries_requirement_id'), table_name='enquiries')
    op.drop_index(op.f('ix_enquiries_listing_id'), table_name='enquiries')
    op.drop_index(op.f('ix_enquiries_buyer_company_id'), table_name='enquiries')
    op.drop_table('enquiries')
    op.drop_index('ix_alerts_user_seen', table_name='alerts')
    op.drop_index(op.f('ix_alerts_requirement_id'), table_name='alerts')
    op.drop_index(op.f('ix_alerts_listing_id'), table_name='alerts')
    op.drop_table('alerts')
    op.drop_index(op.f('ix_requirements_status'), table_name='requirements')
    op.drop_index(op.f('ix_requirements_material_id'), table_name='requirements')
    op.drop_index(op.f('ix_requirements_facility_id'), table_name='requirements')
    op.drop_index(op.f('ix_requirements_category'), table_name='requirements')
    op.drop_table('requirements')
    op.drop_index(op.f('ix_listings_status'), table_name='listings')
    op.drop_index(op.f('ix_listings_material_id'), table_name='listings')
    op.drop_index(op.f('ix_listings_facility_id'), table_name='listings')
    op.drop_index(op.f('ix_listings_data_source_id'), table_name='listings')
    op.drop_table('listings')
    op.drop_index(op.f('ix_users_company_id'), table_name='users')
    op.drop_table('users')
    op.drop_geospatial_index('ix_facilities_location_gist', table_name='facilities', postgresql_using='gist', column_name='location')
    op.drop_index(op.f('ix_facilities_company_id'), table_name='facilities')
    op.drop_index(op.f('ix_facilities_city'), table_name='facilities')
    op.drop_geospatial_table('facilities')
    op.drop_index(op.f('ix_materials_category'), table_name='materials')
    op.drop_index('ix_materials_aliases_gin', table_name='materials', postgresql_using='gin')
    op.drop_table('materials')
    op.drop_table('extractions')
    op.drop_table('data_sources')
    op.drop_index(op.f('ix_companies_name'), table_name='companies')
    op.drop_index(op.f('ix_companies_city'), table_name='companies')
    op.drop_table('companies')
    sa.Enum(name="user_role").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="source_type").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="listing_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="requirement_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="enquiry_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="freight_by").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="quote_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="deal_status").drop(op.get_bind(), checkfirst=True)
    # PostGIS is left installed: other schemas may depend on it.

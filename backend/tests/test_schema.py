from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.models import Company, Facility
from app.schemas.accounts import FacilityRead
from app.schemas.common import GeoPoint

TABLES = {
    "users", "companies", "facilities", "data_sources", "materials", "listings", "requirements",
    "extractions", "enquiries", "messages", "quotes", "meetings", "deals", "ratings", "alerts",
}


def test_migration_creates_all_tables(migrated_engine):
    assert TABLES <= set(inspect(migrated_engine).get_table_names())


def test_location_is_geography_with_gist_index(migrated_engine):
    with migrated_engine.connect() as c:
        col = c.execute(text(
            "select format_type(atttypid, atttypmod) from pg_attribute "
            "where attrelid='facilities'::regclass and attname='location'"
        )).scalar_one()
        idx = c.execute(text("select indexdef from pg_indexes where indexname='ix_facilities_location_gist'")).scalar_one()
    assert col == "geography(Point,4326)"
    assert "USING gist" in idx


def test_facility_location_round_trip_and_radius_search(migrated_engine):
    with Session(migrated_engine) as s:
        co = Company(name="Round-trip Co", city="Mysuru")
        s.add(co)
        s.flush()
        f = Facility(company_id=co.id, name="Plant A", city="Mysuru", location=GeoPoint(lat=12.2958, lng=76.6394).to_wkb())
        s.add(f)
        s.flush()
        s.refresh(f)
        read = FacilityRead.model_validate(f)
        assert read.location is not None
        assert abs(read.location.lat - 12.2958) < 1e-9 and abs(read.location.lng - 76.6394) < 1e-9
        # ST_DWithin on geography uses metres: point ~10 km away is inside 15 km, outside 5 km.
        near = "ST_DWithin(location, ST_GeogFromText('SRID=4326;POINT(76.73 12.30)'), :m)"
        assert s.execute(text(f"select count(*) from facilities where {near}"), {"m": 15000}).scalar_one() == 1
        assert s.execute(text(f"select count(*) from facilities where {near}"), {"m": 5000}).scalar_one() == 0
        s.rollback()


def test_missing_location_stays_null(migrated_engine):
    with Session(migrated_engine) as s:
        co = Company(name="No-coords Co")
        s.add(co)
        s.flush()
        f = Facility(company_id=co.id, name="Unknown site")
        s.add(f)
        s.flush()
        s.refresh(f)
        assert FacilityRead.model_validate(f).location is None
        s.rollback()

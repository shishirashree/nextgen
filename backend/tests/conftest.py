import os
import subprocess
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session, sessionmaker

BACKEND = os.path.dirname(os.path.dirname(__file__))


@pytest.fixture(scope="session")
def migrated_engine() -> Iterator[Engine]:
    """A fresh database at TEST_DATABASE_URL (e.g. symbiomatch_test), migrated to head with Alembic.
    It is never DATABASE_URL: the demo/dev data lives there, and tests drop and recreate this database."""
    from app.config import get_settings

    settings = get_settings()
    if not settings.test_database_url:
        pytest.exit("TEST_DATABASE_URL is not set in backend/.env. Add it (e.g. postgresql+psycopg://localhost/symbiomatch_test).", returncode=2)
    test_url = make_url(settings.test_database_url)
    if test_url.database == make_url(settings.database_url).database:
        pytest.exit("TEST_DATABASE_URL must name a different database than DATABASE_URL.", returncode=2)
    admin = create_engine(test_url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{test_url.database}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{test_url.database}"'))
    env = {**os.environ, "DATABASE_URL": test_url.render_as_string(hide_password=False)}
    subprocess.run([os.path.join(BACKEND, ".venv/bin/alembic"), "upgrade", "head"], cwd=BACKEND, env=env, check=True, capture_output=True)
    engine = create_engine(test_url)
    yield engine
    engine.dispose()
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{test_url.database}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture()
def db_session_factory(migrated_engine) -> Iterator[sessionmaker[Session]]:
    """Sessions bound to one connection whose outer transaction is rolled back after the test."""
    conn = migrated_engine.connect()
    trans = conn.begin()
    yield sessionmaker(bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False)
    trans.rollback()
    conn.close()


@pytest.fixture()
def db(db_session_factory) -> Iterator[Session]:
    s = db_session_factory()
    yield s
    s.close()


@pytest.fixture()
def client(db_session_factory):
    """TestClient whose requests share the test's rolled-back transaction."""
    from fastapi.testclient import TestClient

    from app.db import get_db, get_session_factory
    from app.main import app

    def override():
        s = db_session_factory()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    app.dependency_overrides[get_session_factory] = lambda: db_session_factory
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def uploads_dir(monkeypatch, tmp_path: Path) -> Path:
    """Uploaded files go to a temporary folder."""
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    return tmp_path


@pytest.fixture()
def fresh_cache():
    from app.services import routing

    routing._cache.clear()
    yield
    routing._cache.clear()


@pytest.fixture()
def no_osrm(monkeypatch, fresh_cache):
    """Routing service down (straight line × 1.3) and freight at ₹2 / t-km."""
    from app.config import get_settings
    from app.services import routing

    def down(origin, dests):
        raise OSError("routing service unreachable")

    monkeypatch.setattr(routing, "_fetch_table", down)
    monkeypatch.setattr(get_settings(), "freight_rate_per_tonne_km", 2.0)


@pytest.fixture()
def osrm_unreachable(monkeypatch, fresh_cache):
    """OSRM_URL pointing at a closed local port: every routing call really fails (connection refused). Freight ₹2 / t-km."""
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "osrm_url", "http://127.0.0.1:9")
    monkeypatch.setattr(get_settings(), "freight_rate_per_tonne_km", 2.0)

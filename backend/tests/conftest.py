import os
import subprocess
from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session, sessionmaker

BACKEND = os.path.dirname(os.path.dirname(__file__))


@pytest.fixture(scope="session")
def migrated_engine() -> Iterator[Engine]:
    """Fresh test database (<DATABASE_URL db>_test) migrated to head with Alembic."""
    from app.config import get_settings

    base = make_url(get_settings().database_url)
    test_url = base.set(database=f"{base.database}_test")
    admin = create_engine(base.set(database="postgres"), isolation_level="AUTOCOMMIT")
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

    from app.db import get_db
    from app.main import app

    def override():
        s = db_session_factory()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

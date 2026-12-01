import os
import subprocess
from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url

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

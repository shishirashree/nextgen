"""Import data/public_profiles.csv into the database.

Usage (from backend/):  .venv/bin/python -m app.seed.import_public [path/to/file.csv]
"""
import sys
from pathlib import Path

from ..db import SessionLocal
from ..services.errors import ServiceError
from ..services.public_profiles import import_public_profiles

DEFAULT_CSV = Path(__file__).resolve().parents[3] / "data" / "public_profiles.csv"


def main(argv: list[str]) -> int:
    path = Path(argv[0]) if argv else DEFAULT_CSV
    try:
        f = path.open(newline="", encoding="utf-8-sig")
    except OSError as e:
        print(f"Cannot open {path}: {e.strerror}", file=sys.stderr)
        return 1
    with f, SessionLocal() as db:
        try:
            report = import_public_profiles(db, f)
        except ServiceError as e:
            print(f"{path}: {e.detail}", file=sys.stderr)
            return 1
    print(f"Imported {path}\n{report.summary()}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Create an admin account (admins cannot sign up through the API).

Usage (from backend/):  .venv/bin/python -m app.seed.create_admin admin@yourorg.in
The password is read from the ADMIN_PASSWORD environment variable or prompted for.
"""
import getpass
import os
import sys

from sqlalchemy import select

from ..db import SessionLocal
from ..models import User, UserRole
from ..services.auth import hash_password


def main(argv: list[str]) -> int:
    if len(argv) != 1 or "@" not in argv[0]:
        print("Usage: python -m app.seed.create_admin EMAIL", file=sys.stderr)
        return 1
    email = argv[0].strip().lower()
    password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Password (min 8 characters): ")
    if len(password) < 8:
        print("Password must be at least 8 characters.", file=sys.stderr)
        return 1
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.email == email)) is not None:
            print(f"{email} already has an account.", file=sys.stderr)
            return 1
        db.add(User(email=email, password_hash=hash_password(password), role=UserRole.admin))
        db.commit()
    print(f"Admin {email} created.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

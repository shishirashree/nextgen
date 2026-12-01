"""FastAPI dependencies: current user and role guards."""
from collections.abc import Callable

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from .db import get_db
from .models import User, UserRole
from .services.auth import AuthError, bearer_token, user_from_token

COOKIE_NAME = "sm_access"


def get_current_user(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    sm_access: str | None = Cookie(default=None),
) -> User:
    try:
        return user_from_token(db, bearer_token(authorization, sm_access))
    except AuthError as e:
        raise HTTPException(e.status_code, e.detail)


def require_role(*roles: str) -> Callable[..., User]:
    wanted = {UserRole(r) for r in roles}
    names = " or ".join(sorted(r.value for r in wanted))

    def guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in wanted:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"This page is only for {names} accounts.")
        return user

    return guard


def get_optional_user(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    sm_access: str | None = Cookie(default=None),
) -> User | None:
    """The logged-in user, or None for a visitor (an invalid or expired session also counts as a visitor)."""
    try:
        return user_from_token(db, bearer_token(authorization, sm_access))
    except AuthError:
        return None

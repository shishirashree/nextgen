"""FastAPI dependencies: current user and role guards."""
from collections.abc import Callable

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from .db import get_db
from .models import User, UserRole
from .services.auth import AuthError, decode_access_token

COOKIE_NAME = "sm_access"


def get_current_user(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    sm_access: str | None = Cookie(default=None),
) -> User:
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:]
    elif sm_access:
        token = sm_access
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not logged in.")
    try:
        user_id = decode_access_token(token)
    except AuthError as e:
        raise HTTPException(e.status_code, e.detail)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account no longer exists.")
    return user


def require_role(*roles: str) -> Callable[..., User]:
    wanted = {UserRole(r) for r in roles}
    names = " or ".join(sorted(r.value for r in wanted))

    def guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in wanted:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"This page is only for {names} accounts.")
        return user

    return guard

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import COOKIE_NAME, get_current_user
from ..models import Company, User
from ..schemas.accounts import CompanyRead, FacilityRead, UserRead
from ..schemas.auth import AuthResponse, LoginRequest, MeResponse, SignupRequest
from ..services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        secure=s.cookie_secure,
        max_age=s.jwt_expiry_minutes * 60,
        path="/",
    )


def _me(db: Session, user: User) -> MeResponse:
    company = db.get(Company, user.company_id) if user.company_id else None
    facility = auth_service.primary_facility(db, user.company_id)
    return MeResponse(
        user=UserRead.model_validate(user),
        company=CompanyRead.model_validate(company) if company else None,
        facility=FacilityRead.model_validate(facility) if facility else None,
    )


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(body: SignupRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    try:
        result = auth_service.signup(db, body)
    except auth_service.AuthError as e:
        raise HTTPException(e.status_code, e.detail)
    token = auth_service.create_access_token(result.user)
    _set_cookie(response, token)
    return AuthResponse(access_token=token, **_me(db, result.user).model_dump())


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    try:
        user = auth_service.authenticate(db, body.email, body.password)
    except auth_service.AuthError as e:
        raise HTTPException(e.status_code, e.detail)
    token = auth_service.create_access_token(user)
    _set_cookie(response, token)
    return AuthResponse(access_token=token, **_me(db, user).model_dump())


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/me", response_model=MeResponse)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> MeResponse:
    return _me(db, user)


@router.get("/session", response_model=MeResponse | None)
def session(db: Session = Depends(get_db), sm_access: str | None = Cookie(default=None)) -> MeResponse | None:
    """Like /auth/me but returns null (200) when logged out, so the app can check quietly on load."""
    if not sm_access:
        return None
    try:
        user = db.get(User, auth_service.decode_access_token(sm_access))
    except auth_service.AuthError:
        return None
    return _me(db, user) if user else None

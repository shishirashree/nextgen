"""Authentication domain logic: password hashing, JWTs, signup and login."""
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Company, Facility, ProducerScale, User, UserRole
from ..schemas.auth import SignupRequest
from .errors import ServiceError

ALGORITHM = "HS256"


class AuthError(ServiceError):
    """Raised for expected auth failures; routers map it to an HTTP status."""


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def create_access_token(user: User) -> str:
    s = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": str(user.id),
        "role": user.role.value,
        "iat": now,
        "exp": now + timedelta(minutes=s.jwt_expiry_minutes),
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGORITHM)


def decode_access_token(token: str) -> int:
    """Return the user id in a valid token, else raise AuthError(401)."""
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AuthError(401, "Session is invalid or has expired. Please log in again.")


def user_from_token(db: Session, token: str | None) -> User:
    """The logged-in user for a JWT from the cookie or an Authorization header."""
    if not token:
        raise AuthError(401, "Not logged in.")
    user = db.get(User, decode_access_token(token))
    if user is None:
        raise AuthError(401, "Account no longer exists.")
    return user


def bearer_token(authorization: str | None, cookie: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:]
    return cookie


@dataclass
class SignupResult:
    user: User
    company: Company
    facility: Facility


def signup(db: Session, data: SignupRequest) -> SignupResult:
    email = data.email.lower()
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise AuthError(409, "An account with this email already exists.")

    company = Company(
        name=data.company_name.strip(),
        industry=data.industry,
        city=data.city.strip(),
        claimed=True,
        producer_scale=ProducerScale(data.producer_scale),
        contact_phone=data.phone,
    )
    db.add(company)
    db.flush()
    facility = Facility(
        company_id=company.id,
        name=(data.facility_name or data.company_name).strip(),
        address=data.facility_address.strip(),
        city=data.city.strip(),
        location=data.location.to_wkb(),
    )
    user = User(email=email, password_hash=hash_password(data.password), role=UserRole(data.role), company_id=company.id)
    db.add_all([facility, user])
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AuthError(409, "An account with this email already exists.")
    return SignupResult(user=user, company=company, facility=facility)


def authenticate(db: Session, email: str, password: str) -> User:
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None or not verify_password(password, user.password_hash):
        raise AuthError(401, "Incorrect email or password.")
    return user


def primary_facility(db: Session, company_id: int | None) -> Facility | None:
    if company_id is None:
        return None
    return db.scalar(select(Facility).where(Facility.company_id == company_id).order_by(Facility.id).limit(1))

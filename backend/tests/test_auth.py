import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.db import get_db
from app.main import app
from app.services.auth import create_access_token, decode_access_token, hash_password, verify_password


@pytest.fixture()
def client(migrated_engine):
    """TestClient whose requests run inside one rolled-back transaction."""
    conn = migrated_engine.connect()
    trans = conn.begin()
    TestSession = sessionmaker(bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False)

    def override():
        s = TestSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    trans.rollback()
    conn.close()


def signup_body(role: str, email: str) -> dict:
    return {
        "email": email,
        "password": "s3cure-pass",
        "role": role,
        "company_name": f"{role.title()} Test Pvt Ltd",
        "city": "Mysuru",
        "facility_address": "Plot 12, Hebbal Industrial Area, Mysuru",
        "location": {"lat": 12.3502, "lng": 76.6110},
    }


def test_password_hash_round_trip():
    h = hash_password("correct horse")
    assert h != "correct horse"
    assert verify_password("correct horse", h)
    assert not verify_password("wrong", h)


def test_signup_login_me_flow(client):
    r = client.post("/auth/signup", json=signup_body("supplier", "s1@example.com"))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["user"]["role"] == "supplier"
    assert body["company"]["claimed"] is True and body["company"]["spcb_authorised"] is False
    assert body["facility"]["location"] == {"lat": 12.3502, "lng": 76.6110}
    assert "sm_access" in r.cookies  # httpOnly session cookie

    client.cookies.clear()
    r = client.post("/auth/login", json={"email": "S1@example.com", "password": "s3cure-pass"})
    assert r.status_code == 200
    token = r.json()["access_token"]
    assert decode_access_token(token) == body["user"]["id"]

    client.cookies.clear()
    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200 and r.json()["user"]["email"] == "s1@example.com"


def test_duplicate_email_rejected(client):
    assert client.post("/auth/signup", json=signup_body("buyer", "dup@example.com")).status_code == 201
    r = client.post("/auth/signup", json=signup_body("buyer", "dup@example.com"))
    assert r.status_code == 409 and "already exists" in r.json()["detail"]


def test_signup_cannot_create_admin(client):
    assert client.post("/auth/signup", json=signup_body("admin", "a@example.com")).status_code == 422


def test_wrong_password_401(client):
    client.post("/auth/signup", json=signup_body("buyer", "b@example.com"))
    r = client.post("/auth/login", json={"email": "b@example.com", "password": "nope-nope"})
    assert r.status_code == 401 and r.json()["detail"] == "Incorrect email or password."


def test_unauthenticated_401(client):
    client.cookies.clear()
    assert client.get("/auth/me").status_code == 401
    assert client.get("/supplier/overview").status_code == 401


def test_role_guard_returns_403_for_wrong_role(client):
    sup = client.post("/auth/signup", json=signup_body("supplier", "sup@example.com")).json()["access_token"]
    buy = client.post("/auth/signup", json=signup_body("buyer", "buy@example.com")).json()["access_token"]
    client.cookies.clear()
    as_sup = {"Authorization": f"Bearer {sup}"}
    as_buy = {"Authorization": f"Bearer {buy}"}

    assert client.get("/supplier/overview", headers=as_sup).status_code == 200
    assert client.get("/buyer/overview", headers=as_buy).status_code == 200

    r = client.get("/buyer/overview", headers=as_sup)
    assert r.status_code == 403 and r.json() == {"detail": "This page is only for buyer accounts."}
    r = client.get("/supplier/overview", headers=as_buy)
    assert r.status_code == 403 and r.json() == {"detail": "This page is only for supplier accounts."}


def test_tampered_token_rejected(client):
    from app.models import User, UserRole

    token = create_access_token(User(id=1, role=UserRole.supplier))
    client.cookies.clear()
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}x"}).status_code == 401


def test_session_is_null_when_logged_out_and_me_when_logged_in(client):
    client.cookies.clear()
    r = client.get("/auth/session")
    assert r.status_code == 200 and r.json() is None
    client.post("/auth/signup", json=signup_body("buyer", "sess@example.com"))  # sets cookie
    r = client.get("/auth/session")
    assert r.status_code == 200 and r.json()["user"]["email"] == "sess@example.com"

"""Public profile import and claim. CSV rows here are test inputs only, never seed data."""
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import Company, Facility, Listing, ListingStatus, Material, User, UserRole
from app.seed import import_public
from app.services.auth import hash_password
from app.services.errors import ServiceError
from app.services.public_profiles import (
    CSV_COLUMNS,
    can_claim,
    claim_profile,
    email_domain,
    get_unclaimed,
    import_public_profiles,
    list_unclaimed,
    normalise_domain,
    per_month,
    public_listings,
    set_claim_rules,
)
from tests.test_auth import signup_body

HEADER = ",".join(CSV_COLUMNS)
SRC = "BRSR,https://example.org/brsr-2025.pdf,2025"


def csv_lines(*rows: str) -> list[str]:
    return [HEADER + "\n", *(r + "\n" for r in rows)]


GOOD = [
    f"Test Foundry A,Foundry,Mysuru,Unit 1,Plot 1 Test Area,12.35,76.61,Used Foundry Sand,Foundry sand,false,1200,SiO2 ~85%,{SRC}",
    f"Test Foundry A,Foundry,Mysuru,Unit 1,Plot 1 Test Area,12.35,76.61,Spent Pickle Liquor,Acid,yes,,,{SRC}",
]


def test_header_only_csv_imports_nothing(db):
    report = import_public_profiles(db, csv_lines())
    assert (report.rows, report.imported, report.skipped) == (0, 0, [])


def test_repo_csv_is_header_only():
    lines = (Path(__file__).resolve().parents[2] / "data" / "public_profiles.csv").read_text().splitlines()
    assert lines == [HEADER]


def test_missing_columns_rejected(db):
    with pytest.raises(ServiceError, match="missing column"):
        import_public_profiles(db, ["company_name,lat,lng\n", "X Ltd,1,2\n"])


def test_import_valid_and_invalid_rows(db):
    report = import_public_profiles(
        db,
        csv_lines(
            *GOOD,
            f"Test Brick Co,,Mysuru,,,,76.6,Fly Ash,Ash,false,10,,{SRC}",  # no lat
            "Test Brick Co,,Mysuru,,,12.3,76.6,Fly Ash,Ash,false,10,,BRSR,,2025",  # no source_url
            f"Test Brick Co,,Mysuru,,,12.3,76.6,Fly Ash,Ash,maybe,10,,{SRC}",  # bad boolean
            "Test Brick Co,,Mysuru,,,12.3,76.6,Fly Ash,Ash,false,10,,BLOG,https://x.org,2025",  # bad source type
            ",,,,,,,,,,,,,,",  # blank line ignored
        ),
    )
    assert report.rows == 6 and report.imported == 2 and report.duplicates == 0
    reasons = dict(report.skipped)
    assert "lat is required" in reasons[4]
    assert "source_url is required" in reasons[5]
    assert "is_hazardous" in reasons[6]
    assert "source_type must be one of" in reasons[7]

    company = db.scalar(select(Company).where(Company.name == "Test Foundry A"))
    assert company is not None and company.claimed is False
    assert len(db.scalars(select(Facility).where(Facility.company_id == company.id)).all()) == 1
    listings = public_listings(db, [company.id])
    assert [x.status for x in listings] == [ListingStatus.unclaimed_public] * 2
    assert listings[0].quantity_tonnes_per_month == Decimal("100.000")
    assert listings[0].composition == {"notes": "SiO2 ~85%"}
    assert listings[1].quantity_tonnes_per_month is None and listings[1].composition is None
    assert listings[1].is_hazardous is True and listings[1].price_per_tonne is None
    assert listings[0].data_source.source_url == "https://example.org/brsr-2025.pdf"
    assert db.scalar(select(Company).where(Company.name == "Test Brick Co")) is None


def test_reimport_is_idempotent_and_materials_dedupe(db):
    import_public_profiles(db, csv_lines(*GOOD))
    report = import_public_profiles(
        db, csv_lines(*GOOD, f"Test Cement B,Cement,Bengaluru,,,12.9,77.5,used foundry sand,Foundry sand,false,,,{SRC}")
    )
    assert report.imported == 1 and report.duplicates == 2
    assert len(db.scalars(select(Material).where(Material.name.ilike("used foundry sand"))).all()) == 1
    assert {c.name for c in list_unclaimed(db)} >= {"Test Foundry A", "Test Cement B"}
    assert [c.name for c in list_unclaimed(db, "bengaluru")] == ["Test Cement B"]


def test_claimed_company_name_is_not_reimported(db):
    db.add(Company(name="Test Foundry A", claimed=True))
    db.flush()
    report = import_public_profiles(db, csv_lines(GOOD[0]))
    assert report.imported == 0 and "already registered" in report.skipped[0][1]


def test_per_month_and_domains():
    assert per_month(None) is None
    assert per_month(Decimal("1000")) == Decimal("83.333")
    assert email_domain("Ops@Foundry.Example.IN") == "foundry.example.in"
    assert normalise_domain("@Acme.co.in ") == "acme.co.in"
    for bad in ("gmail.com", "nodot", "a b.com"):
        with pytest.raises(ServiceError):
            normalise_domain(bad)


def test_can_claim_rules():
    c = Company(name="X", email_domain="acme.in", claim_approved_email=None)
    assert can_claim(c, User(email="a@acme.in"))
    assert not can_claim(c, User(email="a@other.in"))
    c.claim_approved_email = "a@other.in"
    assert can_claim(c, User(email="A@other.in"))
    assert not can_claim(Company(name="Y"), User(email="a@acme.in"))


def _unclaimed_id(db) -> int:
    import_public_profiles(db, csv_lines(*GOOD))
    return db.scalar(select(Company.id).where(Company.name == "Test Foundry A"))


def test_set_claim_rules_and_get_unclaimed(db):
    cid = _unclaimed_id(db)
    c = set_claim_rules(db, cid, "@TestFoundry.example", "Owner@Elsewhere.example")
    assert (c.email_domain, c.claim_approved_email) == ("testfoundry.example", "owner@elsewhere.example")
    assert get_unclaimed(db, cid).id == cid
    with pytest.raises(ServiceError):
        get_unclaimed(db, 999_999)


def test_claim_profile_service(db):
    cid = _unclaimed_id(db)
    set_claim_rules(db, cid, "testfoundry.example", None)
    placeholder = Company(name="My signup co", claimed=True)
    db.add(placeholder)
    db.flush()
    user = User(email="ops@testfoundry.example", password_hash="x", role=UserRole.supplier, company_id=placeholder.id)
    db.add(user)
    db.flush()
    placeholder_id = placeholder.id

    company = claim_profile(db, cid, user)
    assert company.claimed and user.company_id == cid and company.claim_approved_email is None
    statuses = db.scalars(select(Listing.status).join(Facility).where(Facility.company_id == cid)).all()
    assert statuses and set(statuses) == {ListingStatus.draft}
    assert db.get(Company, placeholder_id) is None
    with pytest.raises(ServiceError) as e:
        claim_profile(db, cid, user)
    assert e.value.status_code == 409


def test_claim_endpoint(client, db):
    cid = _unclaimed_id(db)
    db.commit()

    assert client.post(f"/profiles/{cid}/claim").status_code == 401
    assert client.post("/auth/signup", json=signup_body("buyer", "b@testfoundry.example")).status_code == 201
    assert client.post(f"/profiles/{cid}/claim").status_code == 403  # buyers cannot claim
    client.cookies.clear()

    assert client.post("/auth/signup", json=signup_body("supplier", "ops@testfoundry.example")).status_code == 201
    r = client.post(f"/profiles/{cid}/claim")
    assert r.status_code == 403 and "ask an admin" in r.json()["detail"]

    admin_client_token = _admin_token(client, db)
    r = client.put(
        f"/admin/profiles/{cid}/claim-rules",
        json={"email_domain": "gmail.com"},
        headers={"Authorization": f"Bearer {admin_client_token}"},
    )
    assert r.status_code == 422
    r = client.put(
        f"/admin/profiles/{cid}/claim-rules",
        json={"email_domain": "testfoundry.example"},
        headers={"Authorization": f"Bearer {admin_client_token}"},
    )
    assert r.status_code == 200 and r.json()["email_domain"] == "testfoundry.example"
    assert client.put(f"/admin/profiles/{cid}/claim-rules", json={}).status_code == 403  # supplier is not admin

    r = client.post(f"/profiles/{cid}/claim")
    assert r.status_code == 200 and r.json()["claimed"] is True
    assert client.get("/supplier/overview").json()["company"]["id"] == cid
    assert client.get(f"/profiles/{cid}").status_code == 404
    assert cid not in [p["company"]["id"] for p in client.get("/profiles").json()]


def test_profiles_endpoint_shows_source(client, db):
    cid = _unclaimed_id(db)
    db.commit()
    r = client.get(f"/profiles/{cid}")
    assert r.status_code == 200
    body = r.json()
    assert body["company"]["claimed"] is False and "email_domain" not in body["company"]
    first = body["listings"][0]
    assert first["status"] == "unclaimed_public" and first["material_name"] == "Used Foundry Sand"
    assert first["source"] == {
        "id": first["source"]["id"],
        "source_type": "BRSR",
        "source_url": "https://example.org/brsr-2025.pdf",
        "source_year": 2025,
        "notes": None,
    }
    assert body["facilities"][0]["location"] == {"lat": 12.35, "lng": 76.61}


def _admin_token(client, db) -> str:
    db.add(User(email="admin@platform.example", password_hash=hash_password("admin-pass-1"), role=UserRole.admin))
    db.commit()
    saved = dict(client.cookies)
    token = client.post("/auth/login", json={"email": "admin@platform.example", "password": "admin-pass-1"}).json()["access_token"]
    client.cookies.clear()
    client.cookies.update(saved)
    return token


def test_cli_reports_missing_file(tmp_path, capsys):
    assert import_public.main([str(tmp_path / "nope.csv")]) == 1
    assert "Cannot open" in capsys.readouterr().err

"""Supplier listing CRUD (P6): own listings only, draft/active/closed, document from a reviewed extraction."""
from pathlib import Path

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.models import DataSource, Enquiry, Extraction, Facility, Listing, SourceType, User
from app.schemas.extraction import Component
from app.services.composition import composition_json, read_composition
from tests.test_auth import signup_body


@pytest.fixture()
def uploads_dir(monkeypatch, tmp_path: Path) -> Path:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    return tmp_path


def signup(client, role: str, email: str) -> dict[str, str]:
    r = client.post("/auth/signup", json=signup_body(role, email))
    assert r.status_code == 201, r.text
    client.cookies.clear()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def facility_id(client, headers) -> int:
    return client.get("/facilities", headers=headers).json()[0]["id"]


def manual_body(fid: int, **overrides) -> dict:
    body = {
        "facility_id": fid,
        "material_name": "  Granulated blast furnace slag ",
        "category": "Slag",
        "quantity_tonnes_per_month": "400",
        "price_per_tonne": None,
        "composition": [{"component": "CaO", "cas_no": None, "percent_min": 35, "percent_max": 42}],
        "properties": {"moisture_pct": 8, "ph": None, "particle_size": ""},
        "is_hazardous": False,
    }
    body.update(overrides)
    return body


# --- Service helpers --------------------------------------------------------


def test_composition_round_trip():
    components = [Component(component="SiO2", percent_min=30, percent_max=40)]
    stored = composition_json(components, "From lab report")
    assert stored == {
        "components": [{"component": "SiO2", "cas_no": None, "percent_min": 30.0, "percent_max": 40.0}],
        "notes": "From lab report",
    }
    assert read_composition(stored) == (components, "From lab report")
    assert composition_json([], None) is None
    assert read_composition({"notes": "public notes"}) == ([], "public notes")  # shape used by the public import
    assert read_composition(None) == ([], None)


# --- CRUD -------------------------------------------------------------------


def test_manual_create_read_update_status(client):
    sup = signup(client, "supplier", "l1@example.com")
    fid = facility_id(client, sup)

    r = client.post("/listings", json=manual_body(fid), headers=sup)
    assert r.status_code == 201, r.text
    listing = r.json()
    assert listing["status"] == "draft"
    assert listing["title"] == "Granulated blast furnace slag" and listing["material_name"] == "Granulated blast furnace slag"
    assert float(listing["quantity_tonnes_per_month"]) == 400 and listing["price_per_tonne"] is None
    assert listing["properties"] == {"moisture_pct": 8}  # empty values are "Not provided", not stored
    assert listing["composition"][0]["component"] == "CaO" and listing["has_document"] is False

    # Same material name in another case reuses the catalogue entry.
    r = client.post("/listings", json=manual_body(fid, material_name="GRANULATED BLAST FURNACE SLAG", status="active"), headers=sup)
    assert r.status_code == 201 and r.json()["material_name"] == "Granulated blast furnace slag" and r.json()["status"] == "active"

    lst = client.get("/listings", headers=sup).json()
    assert [x["id"] for x in lst] == [r.json()["id"], listing["id"]]  # newest first

    upd = {**manual_body(fid, price_per_tonne="650.50", is_hazardous=True, title="GGBS fines"), "status": "active"}
    r = client.put(f"/listings/{listing['id']}", json=upd, headers=sup)
    assert r.status_code == 200, r.text
    assert float(r.json()["price_per_tonne"]) == 650.5 and r.json()["is_hazardous"] is True and r.json()["title"] == "GGBS fines"

    r = client.patch(f"/listings/{listing['id']}/status", json={"status": "closed"}, headers=sup)
    assert r.status_code == 200 and r.json()["status"] == "closed"
    r = client.patch(f"/listings/{listing['id']}/status", json={"status": "unclaimed_public"}, headers=sup)
    assert r.status_code == 422


@pytest.mark.parametrize(
    "overrides",
    [
        {"material_name": " "},
        {"category": ""},
        {"quantity_tonnes_per_month": "-1"},
        {"price_per_tonne": "-5"},
        {"is_hazardous": None},
        {"composition": [{"component": "SiO2", "percent_min": 50, "percent_max": 40}]},
        {"status": "closed"},  # a new listing starts as draft or active
    ],
)
def test_create_validation(client, overrides):
    sup = signup(client, "supplier", "l2@example.com")
    r = client.post("/listings", json=manual_body(facility_id(client, sup), **overrides), headers=sup)
    assert r.status_code == 422


def test_only_suppliers_and_only_own_listings(client, db):
    sup = signup(client, "supplier", "own1@example.com")
    other = signup(client, "supplier", "own2@example.com")
    buyer = signup(client, "buyer", "own3@example.com")
    fid = facility_id(client, sup)
    listing_id = client.post("/listings", json=manual_body(fid), headers=sup).json()["id"]

    assert client.get("/listings", headers=buyer).status_code == 403
    assert client.post("/listings", json=manual_body(fid), headers=buyer).status_code == 403

    assert client.get("/listings", headers=other).json() == []
    assert client.get(f"/listings/{listing_id}", headers=other).status_code == 404
    put = {**manual_body(facility_id(client, other)), "status": "active"}
    assert client.put(f"/listings/{listing_id}", json=put, headers=other).status_code == 404
    assert client.patch(f"/listings/{listing_id}/status", json={"status": "closed"}, headers=other).status_code == 404
    assert client.delete(f"/listings/{listing_id}", headers=other).status_code == 404

    r = client.post("/listings", json=manual_body(fid), headers=other)  # someone else's facility
    assert r.status_code == 422 and r.json()["detail"] == "Choose one of your own facilities."


def test_delete_blocked_once_buyers_enquire(client, db):
    sup = signup(client, "supplier", "del1@example.com")
    signup(client, "buyer", "del2@example.com")
    fid = facility_id(client, sup)
    keep = client.post("/listings", json=manual_body(fid), headers=sup).json()["id"]
    drop = client.post("/listings", json=manual_body(fid), headers=sup).json()["id"]

    assert client.delete(f"/listings/{drop}", headers=sup).status_code == 204
    assert client.get(f"/listings/{drop}", headers=sup).status_code == 404

    buyer_company = db.scalar(select(User.company_id).where(User.email == "del2@example.com"))
    supplier_company = db.scalar(select(Facility.company_id).where(Facility.id == fid))
    db.add(Enquiry(listing_id=keep, buyer_company_id=buyer_company, supplier_company_id=supplier_company))
    db.commit()
    r = client.delete(f"/listings/{keep}", headers=sup)
    assert r.status_code == 409 and "Close it instead" in r.json()["detail"]


# --- Documents --------------------------------------------------------------


def test_create_from_reviewed_extraction(client, db, uploads_dir):
    sup = signup(client, "supplier", "ex1@example.com")
    other = signup(client, "supplier", "ex2@example.com")
    fid = facility_id(client, sup)
    user_id = db.scalar(select(User.id).where(User.email == "ex1@example.com"))
    (uploads_dir / "sds.pdf").write_bytes(b"%PDF-1.4 sds")
    extraction = Extraction(
        uploaded_by=user_id, original_filename="sds.pdf", document_path=f"{uploads_dir}/sds.pdf",
        doc_type="SDS", fields={}, source_snippets={}, reviewed=False,
    )  # fmt: skip
    db.add(extraction)
    db.commit()

    body = manual_body(fid, extraction_id=extraction.id, status="active")
    r = client.post("/listings", json=body, headers=sup)
    assert r.status_code == 409 and "Review and confirm" in r.json()["detail"]

    extraction.reviewed = True
    db.commit()
    other_body = manual_body(facility_id(client, other), extraction_id=extraction.id)
    assert client.post("/listings", json=other_body, headers=other).status_code == 404  # not their upload

    r = client.post("/listings", json=body, headers=sup)
    assert r.status_code == 201, r.text
    listing = r.json()
    assert listing["status"] == "active" and listing["has_document"] and listing["extraction_id"] == extraction.id
    doc = client.get(f"/listings/{listing['id']}/document", headers=sup)
    assert doc.status_code == 200 and doc.content == b"%PDF-1.4 sds"
    assert client.get(f"/listings/{listing['id']}/document", headers=other).status_code == 404

    # Deleting the listing keeps the file: the extraction still points at it.
    assert client.delete(f"/listings/{listing['id']}", headers=sup).status_code == 204
    assert (uploads_dir / "sds.pdf").exists()


def test_attach_and_replace_document(client, uploads_dir):
    sup = signup(client, "supplier", "doc1@example.com")
    listing_id = client.post("/listings", json=manual_body(facility_id(client, sup)), headers=sup).json()["id"]
    assert client.get(f"/listings/{listing_id}/document", headers=sup).status_code == 404

    r = client.post(f"/listings/{listing_id}/document", files={"file": ("x.exe", b"MZ", "application/octet-stream")}, headers=sup)
    assert r.status_code == 415
    r = client.post(f"/listings/{listing_id}/document", files={"file": ("empty.pdf", b"", "application/pdf")}, headers=sup)
    assert r.status_code == 422

    r = client.post(f"/listings/{listing_id}/document", files={"file": ("report.pdf", b"%PDF one", "application/pdf")}, headers=sup)
    assert r.status_code == 200 and r.json()["has_document"] is True
    first = list(uploads_dir.iterdir())
    assert len(first) == 1

    r = client.post(f"/listings/{listing_id}/document", files={"file": ("report2.pdf", b"%PDF two", "application/pdf")}, headers=sup)
    assert r.status_code == 200
    files = list(uploads_dir.iterdir())
    assert len(files) == 1 and files[0] != first[0]  # old file removed
    assert client.get(f"/listings/{listing_id}/document", headers=sup).content == b"%PDF two"

    assert client.delete(f"/listings/{listing_id}", headers=sup).status_code == 204
    assert list(uploads_dir.iterdir()) == []


def test_claimed_public_listing_shows_source(client, db):
    """Listings handed over by a profile claim keep their public source."""
    sup = signup(client, "supplier", "pub1@example.com")
    fid = facility_id(client, sup)
    listing_id = client.post("/listings", json=manual_body(fid), headers=sup).json()["id"]
    listing = db.get(Listing, listing_id)
    source = DataSource(source_type=SourceType.BRSR, source_url="https://example.com/brsr.pdf", source_year=2025)
    db.add(source)
    db.flush()
    listing.data_source_id = source.id
    db.commit()
    r = client.get(f"/listings/{listing_id}", headers=sup)
    assert r.json()["source"]["source_type"] == "BRSR"

"""Buyer requirement CRUD (P7): buyer only, own requirements only, spec ranges, link to a reviewed extraction."""
import pytest
from sqlalchemy import select

from app.models import Enquiry, Extraction, Facility, Material, User
from app.schemas.requirements import SpecRange
from app.services.materials import find_material
from app.services.requirements import spec_json
from tests.test_listings import facility_id, manual_body, signup


def need(fid: int, **overrides) -> dict:
    body = {
        "facility_id": fid,
        "material_name": " Fly ash ",
        "category": "Coal combustion residue",
        "quantity_tonnes_per_month": "250",
        "max_price_per_tonne": None,
        "spec": {"moisture_pct": {"max": 10}, "SiO2_pct": {"min": 35, "max": None}},
    }
    body.update(overrides)
    return body


# --- Service helpers --------------------------------------------------------


def test_spec_json_drops_unset_bounds():
    assert spec_json({"moisture_pct": SpecRange(max=10), "SiO2_pct": SpecRange(min=35, max=60)}) == {
        "moisture_pct": {"max": 10},
        "SiO2_pct": {"min": 35, "max": 60},
    }
    assert spec_json({}) is None


@pytest.mark.parametrize(("bounds", "ok"), [({"min": 1}, True), ({"max": 2}, True), ({}, False), ({"min": 5, "max": 1}, False)])
def test_spec_range_rules(bounds, ok):
    if ok:
        SpecRange.model_validate(bounds)
    else:
        with pytest.raises(ValueError):
            SpecRange.model_validate(bounds)


def test_find_material_by_name_or_alias(db):
    db.add_all([
        Material(name="Pond ash", category="Ash", aliases=["Bottom ash", "Wet ash"]),
        Material(name="Wet ash", category="Ash", aliases=[]),
    ])  # fmt: skip
    db.flush()
    assert find_material(db, "POND ASH").name == "Pond ash"
    assert find_material(db, "bottom ash").name == "Pond ash"  # first alias
    assert find_material(db, "wet ash").name == "Wet ash"  # a name match beats an alias match
    assert find_material(db, "slag") is None


# --- CRUD -------------------------------------------------------------------


def test_create_read_update_status_delete(client, db):
    buyer = signup(client, "buyer", "rq1@example.com")
    fid = facility_id(client, buyer)

    r = client.post("/requirements", json=need(fid), headers=buyer)
    assert r.status_code == 201, r.text
    req = r.json()
    assert req["status"] == "open" and req["material_name"] == "Fly ash" and req["material_id"] is None
    assert float(req["max_distance_km"]) == 150  # default
    assert req["spec"] == {"moisture_pct": {"min": None, "max": 10}, "SiO2_pct": {"min": 35, "max": None}}

    assert [x["id"] for x in client.get("/requirements", headers=buyer).json()] == [req["id"]]
    assert client.get(f"/requirements/{req['id']}", headers=buyer).json()["category"] == "Coal combustion residue"

    db.add(Material(name="Fly ash", category="Coal combustion residue", aliases=[]))
    db.commit()
    upd = {**need(fid, max_distance_km="80", max_price_per_tonne="300", spec={}), "status": "open"}
    r = client.put(f"/requirements/{req['id']}", json=upd, headers=buyer)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["material_id"] is not None  # now linked to the catalogue entry
    assert float(body["max_distance_km"]) == 80 and float(body["max_price_per_tonne"]) == 300 and body["spec"] == {}

    r = client.patch(f"/requirements/{req['id']}/status", json={"status": "closed"}, headers=buyer)
    assert r.status_code == 200 and r.json()["status"] == "closed"
    assert client.patch(f"/requirements/{req['id']}/status", json={"status": "active"}, headers=buyer).status_code == 422

    assert client.delete(f"/requirements/{req['id']}", headers=buyer).status_code == 204
    assert client.get(f"/requirements/{req['id']}", headers=buyer).status_code == 404


@pytest.mark.parametrize(
    "overrides",
    [
        {"category": " "},
        {"quantity_tonnes_per_month": "0"},
        {"quantity_tonnes_per_month": None},
        {"max_price_per_tonne": "-1"},
        {"max_distance_km": "0"},
        {"spec": {"moisture_pct": {}}},
        {"spec": {"moisture_pct": {"min": 12, "max": 10}}},
        {"spec": {"moisture %": {"max": 10}}},
    ],
)
def test_create_validation(client, overrides):
    buyer = signup(client, "buyer", "rq2@example.com")
    assert client.post("/requirements", json=need(facility_id(client, buyer), **overrides), headers=buyer).status_code == 422


def test_only_buyers_and_only_own_requirements(client):
    buyer = signup(client, "buyer", "rq3@example.com")
    other = signup(client, "buyer", "rq4@example.com")
    supplier = signup(client, "supplier", "rq5@example.com")
    fid = facility_id(client, buyer)
    rid = client.post("/requirements", json=need(fid), headers=buyer).json()["id"]

    r = client.get("/requirements", headers=supplier)
    assert r.status_code == 403 and r.json() == {"detail": "This page is only for buyer accounts."}
    assert client.post("/requirements", json=need(fid), headers=supplier).status_code == 403

    assert client.get("/requirements", headers=other).json() == []
    assert client.get(f"/requirements/{rid}", headers=other).status_code == 404
    put = {**need(facility_id(client, other)), "status": "open"}
    assert client.put(f"/requirements/{rid}", json=put, headers=other).status_code == 404
    assert client.patch(f"/requirements/{rid}/status", json={"status": "closed"}, headers=other).status_code == 404
    assert client.delete(f"/requirements/{rid}", headers=other).status_code == 404
    r = client.post("/requirements", json=need(fid), headers=other)
    assert r.status_code == 422 and r.json()["detail"] == "Choose one of your own facilities."


def test_create_from_reviewed_extraction(client, db):
    buyer = signup(client, "buyer", "rq6@example.com")
    fid = facility_id(client, buyer)
    user_id = db.scalar(select(User.id).where(User.email == "rq6@example.com"))
    extraction = Extraction(
        uploaded_by=user_id, original_filename="spec.pdf", document_path="uploads/spec.pdf",
        doc_type="REQUIREMENT_SPEC", fields={}, source_snippets={}, reviewed=False,
    )  # fmt: skip
    db.add(extraction)
    db.commit()

    r = client.post("/requirements", json=need(fid, extraction_id=extraction.id), headers=buyer)
    assert r.status_code == 409 and "Review and confirm" in r.json()["detail"]
    extraction.reviewed = True
    db.commit()
    r = client.post("/requirements", json=need(fid, extraction_id=extraction.id), headers=buyer)
    assert r.status_code == 201 and r.json()["extraction_id"] == extraction.id

    other = signup(client, "buyer", "rq7@example.com")
    r = client.post("/requirements", json=need(facility_id(client, other), extraction_id=extraction.id), headers=other)
    assert r.status_code == 404  # not their upload


def test_delete_blocked_once_enquiries_exist(client, db):
    buyer = signup(client, "buyer", "rq8@example.com")
    supplier = signup(client, "supplier", "rq9@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    sfid = facility_id(client, supplier)
    listing_id = client.post("/listings", json=manual_body(sfid), headers=supplier).json()["id"]
    buyer_company = db.scalar(select(User.company_id).where(User.email == "rq8@example.com"))
    supplier_company = db.scalar(select(Facility.company_id).where(Facility.id == sfid))
    db.add(Enquiry(listing_id=listing_id, requirement_id=rid, buyer_company_id=buyer_company, supplier_company_id=supplier_company))
    db.commit()
    r = client.delete(f"/requirements/{rid}", headers=buyer)
    assert r.status_code == 409 and "Close it instead" in r.json()["detail"]

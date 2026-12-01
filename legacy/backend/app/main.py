"""SymbioMatch REST API (FastAPI)."""
from __future__ import annotations

import os
import re
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from geoalchemy2 import functions as gfn
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from .auth import create_token, current_user, hash_password, require_roles, verify_password
from .config import get_settings
from .db import get_db
from .matching import (
    CORE_SPECS,
    DEFAULT_WEIGHTS,
    SPEC_LABELS,
    potential_buyers_for_listing,
    resolve_weights,
    run_matching,
)
from .models import (
    REVIEW_STATUSES,
    BuyerRequirement,
    ConnectionRequest,
    FreightSetting,
    IndustrialFacility,
    MatchResult,
    MaterialCategory,
    MaterialListing,
    MaterialSpecification,
    SavedSupplier,
    TechnicalReview,
    User,
)
from .normalize import CATEGORY_META, llm_available, normalize
from .places import PLACES
from .routing import road_routes

settings = get_settings()
app = FastAPI(title="SymbioMatch API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_UPLOAD_EXT = {".pdf", ".png", ".jpg", ".jpeg", ".csv", ".xlsx", ".xls", ".doc", ".docx", ".txt"}


def point(lat: float, lng: float):
    return f"SRID=4326;POINT({lng} {lat})"


# ================================================================ serializers
def user_out(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "organization": u.organization,
        "role": u.role,
        "phone": u.phone,
        "preferences": u.preferences or {},
        "matching_weights": resolve_weights(u.preferences),
        "is_demo": u.is_demo,
    }


def facility_out(f: IndustrialFacility) -> dict:
    return {
        "id": f.id,
        "name": f.name,
        "industry_type": f.industry_type,
        "facility_kind": f.facility_kind,
        "city": f.city,
        "address": f.address,
        "latitude": f.latitude,
        "longitude": f.longitude,
        "coordinates_note": f.coordinates_note,
        "is_demo": f.is_demo,
    }


def spec_dict(listing: MaterialListing) -> dict:
    out = {}
    for s in listing.specifications:
        out[s.key] = {
            "label": SPEC_LABELS.get(s.key, s.key),
            "value": s.value_num if s.value_num is not None else s.value_text,
            "unit": s.unit,
        }
    return out


def missing_fields(listing: MaterialListing) -> list[str]:
    specs = {s.key for s in listing.specifications}
    missing = [label for k, label in CORE_SPECS.items() if k not in specs]
    if not listing.physical_state:
        missing.append("Physical state")
    if not listing.description:
        missing.append("Material description")
    if not listing.documents:
        missing.append("Supporting documents")
    if not (listing.contact_email or listing.contact_phone):
        missing.append("Contact information")
    return missing


def listing_out(l: MaterialListing, distance_km: float | None = None, detail: bool = False) -> dict:
    d = {
        "id": l.id,
        "name": l.name,
        "category": {"slug": l.category.slug, "name": l.category.name, "family": l.category.family},
        "source_industry": l.source_industry,
        "quantity_tonnes": l.quantity_tonnes,
        "price_per_tonne": l.price_per_tonne,
        "description": l.description,
        "physical_state": l.physical_state,
        "specifications": spec_dict(l),
        "status": l.status,
        "review_status": l.review_status,
        "ai_normalized": l.ai_normalized,
        "facility": facility_out(l.facility),
        "supplier": {"id": l.supplier.id, "organization": l.supplier.organization},
        "documents": [{"id": doc["id"], "name": doc["name"], "size": doc.get("size")} for doc in (l.documents or [])],
        "missing_fields": missing_fields(l),
        "is_demo": l.is_demo,
        "created_at": l.created_at.isoformat() if l.created_at else None,
        "updated_at": l.updated_at.isoformat() if l.updated_at else None,
    }
    if distance_km is not None:
        d["straight_line_km"] = round(distance_km, 1)
    if detail:
        d["contact"] = {"name": l.contact_name, "email": l.contact_email, "phone": l.contact_phone}
        d["reviews"] = [
            {
                "id": r.id,
                "status": r.status,
                "notes": r.notes,
                "missing_fields": r.missing_fields,
                "reviewer": r.reviewer.full_name,
                "created_at": r.created_at.isoformat(),
            }
            for r in l.reviews
        ]
    return d


def requirement_out(r: BuyerRequirement) -> dict:
    return {
        "id": r.id,
        "material_text": r.material_text,
        "category": {"slug": r.category.slug, "name": r.category.name} if r.category else None,
        "quantity_tonnes": r.quantity_tonnes,
        "max_price_per_tonne": r.max_price_per_tonne,
        "location_name": r.location_name,
        "latitude": r.latitude,
        "longitude": r.longitude,
        "radius_km": r.radius_km,
        "application": r.application,
        "required_specs": r.required_specs or {},
        "additional_requirements": r.additional_requirements,
        "include_related": r.include_related,
        "allow_partial": r.allow_partial,
        "status": r.status,
        "ai_normalized": r.ai_normalized,
        "match_summary": r.match_summary,
        "match_count": len(r.matches),
        "is_demo": r.is_demo,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def request_out(c: ConnectionRequest) -> dict:
    return {
        "id": c.id,
        "status": c.status,
        "quantity_tonnes": c.quantity_tonnes,
        "application": c.application,
        "message": c.message,
        "supplier_response": c.supplier_response,
        "estimate_snapshot": c.estimate_snapshot,
        "requirement_id": c.requirement_id,
        "listing": {
            "id": c.listing.id,
            "name": c.listing.name,
            "price_per_tonne": c.listing.price_per_tonne,
            "facility": c.listing.facility.name,
            "city": c.listing.facility.city,
        },
        "buyer": {"organization": c.buyer.organization, "name": c.buyer.full_name, "email": c.buyer.email},
        "supplier": {"organization": c.supplier.organization, "name": c.supplier.full_name},
        "is_demo": c.is_demo,
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat(),
    }


LISTING_LOAD = (
    selectinload(MaterialListing.specifications),
    selectinload(MaterialListing.category),
    selectinload(MaterialListing.facility),
    selectinload(MaterialListing.supplier),
)


def get_listing(db: Session, listing_id: int, with_reviews: bool = False) -> MaterialListing:
    opts = list(LISTING_LOAD)
    if with_reviews:
        opts.append(selectinload(MaterialListing.reviews).selectinload(TechnicalReview.reviewer))
    l = db.scalar(select(MaterialListing).where(MaterialListing.id == listing_id).options(*opts))
    if l is None:
        raise HTTPException(404, "Listing not found")
    return l


def category_by_slug(db: Session, slug: str) -> MaterialCategory:
    c = db.scalar(select(MaterialCategory).where(MaterialCategory.slug == slug))
    if c is None:
        raise HTTPException(422, f"Unknown material category '{slug}'")
    return c


def freight_rate_for(db: Session, user: User) -> tuple[float, bool]:
    own = db.scalar(select(FreightSetting).where(FreightSetting.user_id == user.id))
    if own:
        return own.rate_per_tonne_km, False
    default = db.scalar(select(FreightSetting).where(FreightSetting.user_id.is_(None)))
    return (default.rate_per_tonne_km if default else settings.default_freight_rate), True


# ================================================================ meta
@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    postgis = db.scalar(select(func.postgis_version()))
    return {"ok": True, "postgis": postgis}


@app.get("/api/meta")
def meta():
    return {
        "normalizer": "llm" if llm_available() else "rules",
        "normalizer_label": f"LLM ({settings.llm_model})" if llm_available() else "Rule-based keyword normaliser (no LLM API key configured)",
        "routing": {"provider": "OSRM", "base_url": settings.osrm_base_url},
        "default_freight_rate": settings.default_freight_rate,
        "default_weights": DEFAULT_WEIGHTS,
        "review_statuses": REVIEW_STATUSES,
        "places": PLACES,
    }


@app.get("/api/categories")
def categories(db: Session = Depends(get_db)):
    cats = db.scalars(select(MaterialCategory).order_by(MaterialCategory.id)).all()
    return [{"id": c.id, "slug": c.slug, "name": c.name, "family": c.family, "description": c.description} for c in cats]


# ================================================================ auth
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    organization: str = Field(min_length=2, max_length=200)
    role: str
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("role")
    @classmethod
    def valid_role(cls, v):
        if v not in ("supplier", "buyer", "reviewer"):
            raise ValueError("role must be supplier, buyer or reviewer")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str


@app.post("/api/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    u = User(
        email=email,
        password_hash=hash_password(body.password),
        full_name=body.full_name.strip(),
        organization=body.organization.strip(),
        role=body.role,
        phone=body.phone,
        preferences={},
    )
    db.add(u)
    db.commit()
    return {"token": create_token(u), "user": user_out(u)}


@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return {"token": create_token(u), "user": user_out(u)}


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


class ProfileIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    organization: str | None = Field(default=None, min_length=2, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    matching_weights: dict[str, float] | None = None


@app.patch("/api/users/me")
def update_me(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for f in ("full_name", "organization", "phone"):
        v = getattr(body, f)
        if v is not None:
            setattr(user, f, v)
    if body.matching_weights is not None:
        w = {k: float(v) for k, v in body.matching_weights.items() if k in DEFAULT_WEIGHTS}
        if any(v < 0 or v > 100 for v in w.values()) or sum(w.values()) <= 0:
            raise HTTPException(422, "Weights must be between 0 and 100 and not all zero")
        user.preferences = {**(user.preferences or {}), "matching_weights": w}
    db.commit()
    return user_out(user)


# ================================================================ freight
class FreightIn(BaseModel):
    rate_per_tonne_km: float = Field(ge=0, le=100)


@app.get("/api/freight")
def get_freight(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rate, is_default = freight_rate_for(db, user)
    return {
        "rate_per_tonne_km": rate,
        "is_default": is_default,
        "label": "Demonstration assumption — not a logistics quotation",
    }


@app.put("/api/freight")
def put_freight(body: FreightIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    own = db.scalar(select(FreightSetting).where(FreightSetting.user_id == user.id))
    if own is None:
        own = FreightSetting(user_id=user.id, rate_per_tonne_km=body.rate_per_tonne_km)
        db.add(own)
    else:
        own.rate_per_tonne_km = body.rate_per_tonne_km
    db.commit()
    return {"rate_per_tonne_km": own.rate_per_tonne_km, "is_default": False}


# ================================================================ facilities / map
@app.get("/api/facilities")
def list_facilities(
    near_lat: float | None = None,
    near_lng: float | None = None,
    radius_km: float | None = Query(default=None, gt=0, le=2000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    q = select(IndustrialFacility)
    if near_lat is not None and near_lng is not None and radius_km:
        q = q.where(gfn.ST_DWithin(IndustrialFacility.location, point(near_lat, near_lng), radius_km * 1000))
    return [facility_out(f) for f in db.scalars(q.order_by(IndustrialFacility.name)).all()]


# ================================================================ listings
SPEC_KEYS_NUM = {"moisture_pct": "%", "purity_pct": "%", "loi_pct": "%", "sio2_pct": "%", "cao_pct": "%", "gcv_kcal_kg": "kcal/kg", "particle_size_um": "µm"}


class ListingIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    category_slug: str
    source_industry: str = Field(min_length=2, max_length=160)
    quantity_tonnes: float = Field(gt=0, le=10_000_000)
    price_per_tonne: float = Field(ge=0, le=10_000_000)
    facility_name: str = Field(min_length=2, max_length=200)
    location_name: str = Field(min_length=2, max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    description: str | None = Field(default=None, max_length=4000)
    physical_state: str | None = Field(default=None, max_length=40)
    moisture_pct: float | None = Field(default=None, ge=0, le=100)
    purity_pct: float | None = Field(default=None, ge=0, le=100)
    chemical_composition: str | None = Field(default=None, max_length=2000)
    extra_specs: dict[str, float] | None = None
    contact_name: str | None = Field(default=None, max_length=160)
    contact_email: EmailStr | None = None
    contact_phone: str | None = Field(default=None, max_length=40)

    @field_validator("description", "physical_state", "chemical_composition", "contact_name", "contact_phone", mode="before")
    @classmethod
    def blank_to_none(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("contact_email", mode="before")
    @classmethod
    def blank_email(cls, v):
        return None if isinstance(v, str) and not v.strip() else v


def _apply_listing(db: Session, l: MaterialListing, body: ListingIn, user: User):
    cat = category_by_slug(db, body.category_slug)
    fac = db.scalar(
        select(IndustrialFacility).where(
            IndustrialFacility.owner_id == user.id, IndustrialFacility.name == body.facility_name.strip()
        )
    )
    if fac is None:
        fac = IndustrialFacility(owner_id=user.id, name=body.facility_name.strip(), industry_type=body.source_industry, facility_kind="supplier", city=body.location_name, latitude=body.latitude, longitude=body.longitude, location=point(body.latitude, body.longitude), coordinates_note="Entered by supplier")
        db.add(fac)
        db.flush()
    else:
        fac.city, fac.latitude, fac.longitude = body.location_name, body.latitude, body.longitude
        fac.location = point(body.latitude, body.longitude)

    text_changed = (l.name, l.description, l.category_id) != (body.name, body.description, cat.id)
    l.name = body.name.strip()
    l.category_id = cat.id
    l.source_industry = body.source_industry
    l.quantity_tonnes = body.quantity_tonnes
    l.price_per_tonne = body.price_per_tonne
    l.facility_id = fac.id
    l.description = body.description
    l.physical_state = body.physical_state
    l.contact_name, l.contact_email, l.contact_phone = body.contact_name, body.contact_email, body.contact_phone

    # Specs: store only what was provided. Clearing a field removes the spec.
    wanted: dict[str, tuple[float | None, str | None, str | None]] = {}
    if body.moisture_pct is not None:
        wanted["moisture_pct"] = (body.moisture_pct, None, "%")
    if body.purity_pct is not None:
        wanted["purity_pct"] = (body.purity_pct, None, "%")
    if body.chemical_composition:
        wanted["chemical_composition"] = (None, body.chemical_composition, None)
    for k, v in (body.extra_specs or {}).items():
        if k in SPEC_KEYS_NUM and v is not None:
            wanted[k] = (float(v), None, SPEC_KEYS_NUM[k])
    existing = {s.key: s for s in l.specifications}
    for k, s in existing.items():
        if k not in wanted:
            l.specifications.remove(s)
    for k, (num, txt, unit) in wanted.items():
        s = existing.get(k)
        if s is None:
            l.specifications.append(MaterialSpecification(key=k, value_num=num, value_text=txt, unit=unit))
        else:
            s.value_num, s.value_text, s.unit = num, txt, unit

    if text_changed or l.ai_normalized is None:
        l.ai_normalized = normalize(l.name, l.description, cat.slug)


@app.get("/api/listings")
def search_listings(
    q: str | None = None,
    category: str | None = None,
    max_price: float | None = Query(default=None, ge=0),
    min_qty: float | None = Query(default=None, ge=0),
    near_lat: float | None = None,
    near_lng: float | None = None,
    radius_km: float | None = Query(default=None, gt=0, le=2000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    dist = None
    query = select(MaterialListing).join(IndustrialFacility).where(MaterialListing.status == "active")
    if near_lat is not None and near_lng is not None:
        dist = (gfn.ST_Distance(IndustrialFacility.location, point(near_lat, near_lng)) / 1000.0).label("d")
        query = select(MaterialListing, dist).join(IndustrialFacility).where(MaterialListing.status == "active")
        if radius_km:
            query = query.where(gfn.ST_DWithin(IndustrialFacility.location, point(near_lat, near_lng), radius_km * 1000))
    if category:
        cat_ids = db.scalars(select(MaterialCategory.id).where(MaterialCategory.slug.in_(category.split(",")))).all()
        query = query.where(MaterialListing.category_id.in_(cat_ids))
    if max_price is not None:
        query = query.where(MaterialListing.price_per_tonne <= max_price)
    if min_qty is not None:
        query = query.where(MaterialListing.quantity_tonnes >= min_qty)
    query = query.options(*LISTING_LOAD)
    rows = db.execute(query).all()

    results = []
    terms = [t for t in re.split(r"\s+", (q or "").lower().strip()) if t]
    for row in rows:
        l = row[0]
        if terms:
            norm = l.ai_normalized or {}
            hay = " ".join(
                str(x or "")
                for x in (l.name, l.description, l.source_industry, l.category.name, l.facility.name, l.facility.city, norm.get("material_name"), norm.get("source_process"))
            ).lower()
            if not all(t in hay for t in terms):
                continue
        results.append(listing_out(l, float(row[1]) if dist is not None else None))
    if dist is not None:
        results.sort(key=lambda x: x["straight_line_km"])
    return results


@app.get("/api/listings/mine")
def my_listings(user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    ls = db.scalars(
        select(MaterialListing).where(MaterialListing.supplier_id == user.id).options(*LISTING_LOAD).order_by(MaterialListing.created_at.desc())
    ).all()
    return [listing_out(l) for l in ls]


@app.get("/api/listings/{listing_id}")
def listing_detail(listing_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return listing_out(get_listing(db, listing_id, with_reviews=True), detail=True)


@app.post("/api/listings", status_code=201)
def create_listing(body: ListingIn, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = MaterialListing(supplier_id=user.id, documents=[], specifications=[])
    _apply_listing(db, l, body, user)
    db.add(l)
    db.commit()
    return listing_out(get_listing(db, l.id, with_reviews=True), detail=True)


def owned_listing(db: Session, listing_id: int, user: User) -> MaterialListing:
    l = get_listing(db, listing_id, with_reviews=True)
    if l.supplier_id != user.id:
        raise HTTPException(403, "You can only modify your own listings")
    return l


@app.put("/api/listings/{listing_id}")
def update_listing(listing_id: int, body: ListingIn, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = owned_listing(db, listing_id, user)
    _apply_listing(db, l, body, user)
    db.commit()
    return listing_out(get_listing(db, l.id, with_reviews=True), detail=True)


@app.delete("/api/listings/{listing_id}", status_code=204)
def delete_listing(listing_id: int, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = owned_listing(db, listing_id, user)
    for doc in l.documents or []:
        try:
            os.remove(doc["path"])
        except OSError:
            pass
    db.delete(l)
    db.commit()


@app.post("/api/listings/{listing_id}/renormalize")
def renormalize(listing_id: int, user: User = Depends(require_roles("supplier", "reviewer")), db: Session = Depends(get_db)):
    l = get_listing(db, listing_id, with_reviews=True)
    if user.role == "supplier" and l.supplier_id != user.id:
        raise HTTPException(403, "You can only modify your own listings")
    l.ai_normalized = normalize(l.name, l.description, l.category.slug)
    db.commit()
    return listing_out(l, detail=True)


@app.post("/api/listings/{listing_id}/documents", status_code=201)
async def upload_document(listing_id: int, file: UploadFile = File(...), user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = owned_listing(db, listing_id, user)
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_UPLOAD_EXT:
        raise HTTPException(422, f"File type {ext or '(none)'} not allowed")
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File exceeds 10 MB limit")
    os.makedirs(settings.upload_dir, exist_ok=True)
    doc_id = uuid.uuid4().hex
    path = os.path.join(settings.upload_dir, f"{doc_id}{ext}")
    with open(path, "wb") as fh:
        fh.write(data)
    safe_name = re.sub(r"[^\w.\- ]", "_", file.filename or f"document{ext}")[:150]
    l.documents = [*(l.documents or []), {"id": doc_id, "name": safe_name, "path": path, "size": len(data)}]
    db.commit()
    return listing_out(l, detail=True)


@app.get("/api/listings/{listing_id}/documents/{doc_id}")
def download_document(listing_id: int, doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    l = get_listing(db, listing_id)
    doc = next((d for d in (l.documents or []) if d["id"] == doc_id), None)
    if doc is None or not os.path.exists(doc["path"]):
        raise HTTPException(404, "Document not found")
    return FileResponse(doc["path"], filename=doc["name"])


@app.delete("/api/listings/{listing_id}/documents/{doc_id}")
def delete_document(listing_id: int, doc_id: str, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = owned_listing(db, listing_id, user)
    doc = next((d for d in (l.documents or []) if d["id"] == doc_id), None)
    if doc is None:
        raise HTTPException(404, "Document not found")
    try:
        os.remove(doc["path"])
    except OSError:
        pass
    l.documents = [d for d in l.documents if d["id"] != doc_id]
    db.commit()
    return listing_out(l, detail=True)


@app.get("/api/listings/{listing_id}/potential-buyers")
def potential_buyers(listing_id: int, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    l = owned_listing(db, listing_id, user)
    return potential_buyers_for_listing(db, l)


# ================================================================ requirements & matching
class RequirementIn(BaseModel):
    material_text: str = Field(min_length=2, max_length=200)
    category_slug: str | None = None
    quantity_tonnes: float = Field(gt=0, le=10_000_000)
    max_price_per_tonne: float | None = Field(default=None, ge=0)
    location_name: str = Field(min_length=2, max_length=200)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_km: float = Field(default=100, gt=0, le=1000)
    application: str | None = Field(default=None, max_length=200)
    required_specs: dict[str, float | None] = Field(default_factory=dict)
    additional_requirements: str | None = Field(default=None, max_length=2000)
    include_related: bool = False
    allow_partial: bool = False


def _requirement_query():
    return select(BuyerRequirement).options(selectinload(BuyerRequirement.category), selectinload(BuyerRequirement.matches))


def own_requirement(db: Session, rid: int, user: User) -> BuyerRequirement:
    r = db.scalar(_requirement_query().where(BuyerRequirement.id == rid))
    if r is None:
        raise HTTPException(404, "Requirement not found")
    if r.buyer_id != user.id:
        raise HTTPException(403, "Not your requirement")
    return r


def _match(db: Session, r: BuyerRequirement, user: User) -> dict:
    summary = run_matching(db, r, resolve_weights(user.preferences))
    summary["weights"] = resolve_weights(user.preferences)
    summary["run_at"] = datetime.now(timezone.utc).isoformat()
    r.match_summary = summary
    db.commit()
    return summary


@app.get("/api/requirements/mine")
def my_requirements(user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    rs = db.scalars(_requirement_query().where(BuyerRequirement.buyer_id == user.id).order_by(BuyerRequirement.created_at.desc())).all()
    return [requirement_out(r) for r in rs]


@app.post("/api/requirements", status_code=201)
def create_requirement(body: RequirementIn, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    norm = normalize(body.material_text, body.additional_requirements, body.category_slug)
    slug = body.category_slug or norm["category_slug"]
    cat = category_by_slug(db, slug)
    specs = {k: v for k, v in body.required_specs.items() if v is not None and re.fullmatch(r"[a-z0-9_]+_(min|max)", k)}
    r = BuyerRequirement(
        buyer_id=user.id,
        category_id=cat.id,
        material_text=body.material_text.strip(),
        quantity_tonnes=body.quantity_tonnes,
        max_price_per_tonne=body.max_price_per_tonne,
        location_name=body.location_name,
        latitude=body.latitude,
        longitude=body.longitude,
        location=point(body.latitude, body.longitude),
        radius_km=body.radius_km,
        application=body.application,
        required_specs=specs,
        additional_requirements=body.additional_requirements,
        include_related=body.include_related,
        allow_partial=body.allow_partial,
        ai_normalized=norm,
    )
    db.add(r)
    db.commit()
    _match(db, r, user)
    db.refresh(r)
    return requirement_out(db.scalar(_requirement_query().where(BuyerRequirement.id == r.id)))


@app.get("/api/requirements/{rid}")
def requirement_detail(rid: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    return requirement_out(own_requirement(db, rid, user))


@app.delete("/api/requirements/{rid}", status_code=204)
def delete_requirement(rid: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    db.delete(own_requirement(db, rid, user))
    db.commit()


@app.post("/api/requirements/{rid}/match")
def rerun_matching(rid: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    r = own_requirement(db, rid, user)
    return _match(db, r, user)


@app.get("/api/requirements/{rid}/matches")
def requirement_matches(rid: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    r = own_requirement(db, rid, user)
    ms = db.scalars(
        select(MatchResult)
        .where(MatchResult.requirement_id == r.id)
        .options(*(selectinload(MatchResult.listing).options(o) for o in (
            selectinload(MaterialListing.specifications),
            selectinload(MaterialListing.category),
            selectinload(MaterialListing.facility),
            selectinload(MaterialListing.supplier),
        )))
        .order_by(MatchResult.score.desc())
    ).all()
    return {
        "requirement": requirement_out(r),
        "matches": [
            {
                "id": m.id,
                "score": m.score,
                "label": m.label,
                "reasons": m.reasons,
                "missing_info": m.missing_info,
                "breakdown": m.breakdown,
                "straight_line_km": m.straight_line_km,
                "listing": listing_out(m.listing),
            }
            for m in ms
        ],
    }


# ================================================================ routing
class LatLng(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Dest(LatLng):
    id: int | str


class RoutesIn(BaseModel):
    origin: LatLng
    destinations: list[Dest] = Field(max_length=25)
    geometry: bool = False


@app.post("/api/routes")
async def routes(body: RoutesIn, user: User = Depends(current_user)):
    results = await road_routes(
        (body.origin.lat, body.origin.lng), [(d.lat, d.lng) for d in body.destinations], body.geometry
    )
    return [{"id": d.id, **r} for d, r in zip(body.destinations, results)]


# ================================================================ saved suppliers
@app.get("/api/saved")
def saved(user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    ids = db.scalars(select(SavedSupplier.listing_id).where(SavedSupplier.buyer_id == user.id)).all()
    if not ids:
        return []
    ls = db.scalars(select(MaterialListing).where(MaterialListing.id.in_(ids)).options(*LISTING_LOAD)).all()
    return [listing_out(l) for l in ls]


@app.post("/api/saved/{listing_id}", status_code=201)
def save_supplier(listing_id: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    get_listing(db, listing_id)
    if not db.scalar(select(SavedSupplier).where(SavedSupplier.buyer_id == user.id, SavedSupplier.listing_id == listing_id)):
        db.add(SavedSupplier(buyer_id=user.id, listing_id=listing_id))
        db.commit()
    return {"saved": True}


@app.delete("/api/saved/{listing_id}")
def unsave_supplier(listing_id: int, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    s = db.scalar(select(SavedSupplier).where(SavedSupplier.buyer_id == user.id, SavedSupplier.listing_id == listing_id))
    if s:
        db.delete(s)
        db.commit()
    return {"saved": False}


# ================================================================ connection requests
class RequestIn(BaseModel):
    listing_id: int
    requirement_id: int | None = None
    quantity_tonnes: float = Field(gt=0, le=10_000_000)
    application: str | None = Field(default=None, max_length=200)
    message: str | None = Field(default=None, max_length=2000)
    estimate_snapshot: dict | None = None


class RequestUpdate(BaseModel):
    status: str
    supplier_response: str | None = Field(default=None, max_length=2000)


REQ_LOAD = (
    selectinload(ConnectionRequest.listing).selectinload(MaterialListing.facility),
    selectinload(ConnectionRequest.buyer),
    selectinload(ConnectionRequest.supplier),
)


@app.post("/api/requests", status_code=201)
def create_request(body: RequestIn, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    l = get_listing(db, body.listing_id)
    if l.status != "active":
        raise HTTPException(409, "This listing is no longer active")
    if body.requirement_id is not None:
        own_requirement(db, body.requirement_id, user)
    dup = db.scalar(
        select(ConnectionRequest).where(
            ConnectionRequest.buyer_id == user.id,
            ConnectionRequest.listing_id == l.id,
            ConnectionRequest.status == "pending",
        )
    )
    if dup:
        raise HTTPException(409, "You already have a pending quote request for this listing")
    c = ConnectionRequest(
        buyer_id=user.id,
        supplier_id=l.supplier_id,
        listing_id=l.id,
        requirement_id=body.requirement_id,
        quantity_tonnes=body.quantity_tonnes,
        application=body.application,
        message=body.message,
        estimate_snapshot=body.estimate_snapshot,
        status="pending",
    )
    db.add(c)
    db.commit()
    return request_out(db.scalar(select(ConnectionRequest).where(ConnectionRequest.id == c.id).options(*REQ_LOAD)))


@app.get("/api/requests")
def list_requests(user: User = Depends(require_roles("buyer", "supplier")), db: Session = Depends(get_db)):
    col = ConnectionRequest.buyer_id if user.role == "buyer" else ConnectionRequest.supplier_id
    cs = db.scalars(select(ConnectionRequest).where(col == user.id).options(*REQ_LOAD).order_by(ConnectionRequest.created_at.desc())).all()
    return [request_out(c) for c in cs]


ALLOWED_TRANSITIONS = {"pending": {"accepted", "rejected"}, "accepted": {"completed", "rejected"}}


@app.patch("/api/requests/{req_id}")
def update_request(req_id: int, body: RequestUpdate, user: User = Depends(require_roles("supplier")), db: Session = Depends(get_db)):
    c = db.scalar(select(ConnectionRequest).where(ConnectionRequest.id == req_id).options(*REQ_LOAD))
    if c is None:
        raise HTTPException(404, "Request not found")
    if c.supplier_id != user.id:
        raise HTTPException(403, "Only the receiving supplier can update this request")
    if body.status not in ALLOWED_TRANSITIONS.get(c.status, set()):
        raise HTTPException(409, f"Cannot change status from {c.status} to {body.status}")
    c.status = body.status
    if body.supplier_response is not None:
        c.supplier_response = body.supplier_response
    db.commit()
    return request_out(c)


# ================================================================ technical review
class ReviewIn(BaseModel):
    status: str
    notes: str | None = Field(default=None, max_length=4000)
    missing_fields: list[str] = Field(default_factory=list)

    @field_validator("status")
    @classmethod
    def valid_status(cls, v):
        if v not in REVIEW_STATUSES:
            raise ValueError(f"status must be one of {REVIEW_STATUSES}")
        return v


@app.get("/api/review/listings")
def review_queue(
    review_status: str | None = None,
    user: User = Depends(require_roles("reviewer")),
    db: Session = Depends(get_db),
):
    q = select(MaterialListing).options(*LISTING_LOAD).order_by(MaterialListing.updated_at.desc())
    if review_status:
        q = q.where(MaterialListing.review_status == review_status)
    return [listing_out(l) for l in db.scalars(q).all()]


@app.post("/api/review/listings/{listing_id}", status_code=201)
def add_review(listing_id: int, body: ReviewIn, user: User = Depends(require_roles("reviewer")), db: Session = Depends(get_db)):
    l = get_listing(db, listing_id, with_reviews=True)
    db.add(TechnicalReview(listing_id=l.id, reviewer_id=user.id, status=body.status, notes=body.notes, missing_fields=body.missing_fields))
    l.review_status = body.status
    db.commit()
    db.expire(l)
    return listing_out(get_listing(db, listing_id, with_reviews=True), detail=True)


# ================================================================ dashboards & notifications
@app.get("/api/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == "supplier":
        ls = db.scalars(select(MaterialListing).where(MaterialListing.supplier_id == user.id).options(*LISTING_LOAD)).all()
        active = [l for l in ls if l.status == "active"]
        reqs = db.scalars(select(ConnectionRequest).where(ConnectionRequest.supplier_id == user.id).options(*REQ_LOAD).order_by(ConnectionRequest.created_at.desc())).all()
        buyer_matches = 0
        per_listing = []
        for l in active:
            n = len(potential_buyers_for_listing(db, l))
            buyer_matches += n
            per_listing.append({"name": l.name, "potential_buyers": n, "quantity": l.quantity_tonnes})
        by_cat = Counter()
        for l in active:
            by_cat[l.category.name] += l.quantity_tonnes
        status_counts = Counter(c.status for c in reqs)
        return {
            "role": "supplier",
            "stats": {
                "active_listings": len(active),
                "total_quantity": sum(l.quantity_tonnes for l in active),
                "potential_buyer_matches": buyer_matches,
                "incoming_requests": sum(1 for c in reqs if c.status == "pending"),
            },
            "charts": {
                "quantity_by_category": [{"name": k, "value": v} for k, v in by_cat.most_common()],
                "buyers_per_listing": per_listing,
                "requests_by_status": [{"name": s, "value": status_counts.get(s, 0)} for s in ("pending", "accepted", "rejected", "completed")],
            },
            "recent_requests": [request_out(c) for c in reqs[:5]],
        }

    if user.role == "buyer":
        rs = db.scalars(_requirement_query().where(BuyerRequirement.buyer_id == user.id).order_by(BuyerRequirement.created_at.desc())).all()
        active = [r for r in rs if r.status == "active"]
        listing_ids = {m.listing_id for r in active for m in r.matches}
        saved_n = db.scalar(select(func.count()).select_from(SavedSupplier).where(SavedSupplier.buyer_id == user.id))
        reqs = db.scalars(select(ConnectionRequest).where(ConnectionRequest.buyer_id == user.id).options(*REQ_LOAD).order_by(ConnectionRequest.created_at.desc())).all()
        label_counts = Counter(m.label for r in active for m in r.matches)
        # Lowest estimated delivered cost comes from quote snapshots the buyer computed with OSRM
        snaps = [c.estimate_snapshot for c in reqs if c.estimate_snapshot and c.estimate_snapshot.get("delivered_cost_per_tonne")]
        lowest = min(snaps, key=lambda s: s["delivered_cost_per_tonne"]) if snaps else None
        return {
            "role": "buyer",
            "stats": {
                "active_requirements": len(active),
                "potential_suppliers": len(listing_ids),
                "saved_suppliers": saved_n,
                "pending_quotes": sum(1 for c in reqs if c.status == "pending"),
                "lowest_delivered": lowest,
            },
            "charts": {
                "matches_per_requirement": [
                    {"name": f"#{r.id} {r.material_text}", "matches": len(r.matches), "qty": r.quantity_tonnes} for r in active
                ],
                "match_labels": [{"name": k, "value": v} for k, v in label_counts.items()],
            },
            "requirements": [requirement_out(r) for r in rs[:5]],
            "recent_requests": [request_out(c) for c in reqs[:5]],
        }

    # reviewer
    ls = db.scalars(select(MaterialListing).options(*LISTING_LOAD)).all()
    sc = Counter(l.review_status for l in ls)
    gaps = Counter()
    for l in ls:
        for m in missing_fields(l):
            gaps[m] += 1
    return {
        "role": "reviewer",
        "stats": {
            "total_listings": len(ls),
            "pending_review": sc.get("review_pending", 0),
            "more_info_required": sc.get("more_information_required", 0),
            "lab_recommended": sc.get("lab_verification_recommended", 0),
            "complete": sc.get("information_complete", 0),
        },
        "charts": {
            "review_status": [{"name": s, "value": sc.get(s, 0)} for s in REVIEW_STATUSES],
            "common_gaps": [{"name": k, "value": v} for k, v in gaps.most_common(6)],
        },
        "queue": [listing_out(l) for l in ls if l.review_status == "review_pending"][:6],
    }


@app.get("/api/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(days=30)
    items = []
    if user.role in ("buyer", "supplier"):
        col = ConnectionRequest.buyer_id if user.role == "buyer" else ConnectionRequest.supplier_id
        for c in db.scalars(select(ConnectionRequest).where(col == user.id, ConnectionRequest.updated_at >= since).options(*REQ_LOAD).order_by(ConnectionRequest.updated_at.desc()).limit(8)).all():
            if user.role == "supplier":
                text = f"{c.buyer.organization} requested a quote for {c.quantity_tonnes:,.0f} t of {c.listing.name}"
            else:
                text = f"Quote request for {c.listing.name} is {c.status}"
            items.append({"id": f"req-{c.id}", "text": text, "href": "/app/requests", "at": c.updated_at.isoformat(), "status": c.status})
    if user.role == "supplier":
        rv = db.scalars(
            select(TechnicalReview).join(MaterialListing).where(MaterialListing.supplier_id == user.id, TechnicalReview.created_at >= since).options(selectinload(TechnicalReview.listing)).order_by(TechnicalReview.created_at.desc()).limit(5)
        ).all()
        for r in rv:
            items.append({"id": f"rev-{r.id}", "text": f"Technical review on {r.listing.name}: {r.status.replace('_', ' ')}", "href": "/app/listings", "at": r.created_at.isoformat(), "status": r.status})
    if user.role == "reviewer":
        n = db.scalar(select(func.count()).select_from(MaterialListing).where(MaterialListing.review_status == "review_pending"))
        items.append({"id": "queue", "text": f"{n} listings awaiting technical review", "href": "/app/review", "at": datetime.now(timezone.utc).isoformat(), "status": "review_pending"})
    items.sort(key=lambda i: i["at"], reverse=True)
    return items

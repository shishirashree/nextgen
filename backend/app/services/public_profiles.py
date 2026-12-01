"""Public company profiles: CSV import, listing and claiming (code.md §4).

Seed data comes only from data/public_profiles.csv, which the team fills in from public
sources. Nothing is guessed: a missing number stays null, and a row without coordinates
or a source URL is skipped and reported.
"""
import csv
from collections.abc import Iterable
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from ..models import (
    Company,
    DataSource,
    Facility,
    Listing,
    ListingStatus,
    Material,
    Rating,
    Requirement,
    RequirementStatus,
    SourceType,
    User,
)
from ..schemas.accounts import CompanyRead
from ..schemas.catalogue import DataSourceRead
from ..schemas.common import GeoPoint
from ..schemas.profiles import CompanyProfile, ProfileFacility, ProfileListing, RatingSummary, ReceivedRating
from .composition import read_composition
from .errors import ServiceError

CSV_COLUMNS = [
    "company_name", "industry", "city", "facility_name", "address", "lat", "lng",
    "material_name", "material_category", "is_hazardous", "quantity_tonnes_per_year",
    "composition_notes", "source_type", "source_url", "source_year",
]  # fmt: skip

# Personal mailbox providers can never prove that someone works at a company.
FREE_EMAIL_DOMAINS = frozenset(
    {"gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com",
     "live.com", "icloud.com", "rediffmail.com", "proton.me", "protonmail.com", "aol.com", "zoho.com"}
)  # fmt: skip

MONTHS_PER_YEAR = Decimal(12)
QUANTITY_STEP = Decimal("0.001")


class PublicProfileRow(BaseModel):
    """One validated CSV row. Blank cells become None."""

    company_name: str = Field(min_length=2, max_length=255)
    industry: str | None = Field(default=None, max_length=160)
    city: str | None = Field(default=None, max_length=120)
    facility_name: str | None = Field(default=None, max_length=255)
    address: str | None = None
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    material_name: str = Field(min_length=2, max_length=160)
    material_category: str = Field(min_length=2, max_length=120)
    is_hazardous: bool
    quantity_tonnes_per_year: Decimal | None = Field(default=None, ge=0)
    composition_notes: str | None = None
    source_type: SourceType
    source_url: str
    source_year: int | None = Field(default=None, ge=1990, le=2100)

    @field_validator("*", mode="before")
    @classmethod
    def blank_to_none(cls, v: Any) -> Any:
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    @field_validator("source_type", mode="before")
    @classmethod
    def upper_source_type(cls, v: Any) -> Any:
        return v.upper() if isinstance(v, str) else v

    @field_validator("source_url")
    @classmethod
    def http_url(cls, v: str) -> str:
        if not v.lower().startswith(("http://", "https://")):
            raise ValueError("must start with http:// or https://")
        return v


@dataclass
class ImportReport:
    rows: int = 0
    imported: int = 0
    duplicates: int = 0
    skipped: list[tuple[int, str]] = field(default_factory=list)

    def summary(self) -> str:
        lines = [
            f"Rows read: {self.rows}",
            f"Listings imported: {self.imported}",
            f"Already imported (unchanged): {self.duplicates}",
            f"Skipped: {len(self.skipped)}",
        ]
        lines += [f"  line {line}: {reason}" for line, reason in self.skipped]
        return "\n".join(lines)


def _explain(err: ValidationError) -> str:
    parts = []
    for e in err.errors():
        name = ".".join(str(p) for p in e["loc"]) or "row"
        if e.get("input") is None:
            msg = "is required"
        elif e["type"] == "enum":
            msg = f"must be one of {', '.join(t.value for t in SourceType)}"
        else:
            msg = e["msg"]
        parts.append(f"{name} {msg}")
    return "; ".join(parts)


def per_month(tonnes_per_year: Decimal | None) -> Decimal | None:
    if tonnes_per_year is None:
        return None
    return (tonnes_per_year / MONTHS_PER_YEAR).quantize(QUANTITY_STEP, rounding=ROUND_HALF_UP)


def _get_or_create_material(db: Session, row: PublicProfileRow) -> Material:
    material = db.scalar(select(Material).where(func.lower(Material.name) == row.material_name.lower()))
    if material is None:
        material = Material(name=row.material_name, category=row.material_category, is_hazardous=row.is_hazardous, aliases=[])
        db.add(material)
        db.flush()
    elif row.is_hazardous and not material.is_hazardous:
        material.is_hazardous = True
    return material


def _get_or_create_source(db: Session, row: PublicProfileRow) -> DataSource:
    year_match = DataSource.source_year.is_(None) if row.source_year is None else DataSource.source_year == row.source_year
    source = db.scalar(
        select(DataSource).where(DataSource.source_type == row.source_type, DataSource.source_url == row.source_url, year_match)
    )
    if source is None:
        source = DataSource(source_type=row.source_type, source_url=row.source_url, source_year=row.source_year)
        db.add(source)
        db.flush()
    return source


def _import_row(db: Session, row: PublicProfileRow) -> bool:
    """Create the rows behind one CSV line. Returns False if the listing already existed."""
    companies = db.scalars(select(Company).where(func.lower(Company.name) == row.company_name.lower())).all()
    if any(c.claimed for c in companies):
        raise ServiceError(409, "a company with this name is already registered on the platform; not imported")
    company = companies[0] if companies else None
    if company is None:
        company = Company(name=row.company_name, industry=row.industry, city=row.city, claimed=False)
        db.add(company)
        db.flush()

    facility_name = row.facility_name or row.company_name
    facility = db.scalar(
        select(Facility).where(Facility.company_id == company.id, func.lower(Facility.name) == facility_name.lower())
    )
    if facility is None:
        facility = Facility(
            company_id=company.id,
            name=facility_name,
            address=row.address,
            city=row.city,
            location=GeoPoint(lat=row.lat, lng=row.lng).to_wkb(),
        )
        db.add(facility)
        db.flush()

    material = _get_or_create_material(db, row)
    source = _get_or_create_source(db, row)
    exists = db.scalar(
        select(Listing.id).where(
            Listing.facility_id == facility.id, Listing.material_id == material.id, Listing.data_source_id == source.id
        )
    )
    if exists is not None:
        return False
    db.add(
        Listing(
            facility_id=facility.id,
            material_id=material.id,
            title=row.material_name,
            quantity_tonnes_per_month=per_month(row.quantity_tonnes_per_year),
            price_per_tonne=None,
            composition={"notes": row.composition_notes} if row.composition_notes else None,
            is_hazardous=row.is_hazardous,
            status=ListingStatus.unclaimed_public,
            data_source_id=source.id,
        )
    )
    db.flush()
    return True


def import_public_profiles(db: Session, lines: Iterable[str]) -> ImportReport:
    """Import CSV text. Invalid rows are skipped and reported; valid rows are committed."""
    reader = csv.DictReader(lines)
    report = ImportReport()
    if reader.fieldnames is None:
        return report
    missing = [c for c in CSV_COLUMNS if c not in reader.fieldnames]
    if missing:
        raise ServiceError(400, f"CSV header is missing column(s): {', '.join(missing)}")

    for raw in reader:
        if all(not (v or "").strip() for k, v in raw.items() if k is not None):
            continue
        report.rows += 1
        line = reader.line_num
        try:
            row = PublicProfileRow.model_validate({c: raw.get(c) for c in CSV_COLUMNS})
        except ValidationError as e:
            report.skipped.append((line, _explain(e)))
            continue
        try:
            with db.begin_nested():
                created = _import_row(db, row)
        except ServiceError as e:
            report.skipped.append((line, e.detail))
            continue
        except SQLAlchemyError as e:
            report.skipped.append((line, f"database rejected the row ({type(e.__cause__ or e).__name__})"))
            continue
        if created:
            report.imported += 1
        else:
            report.duplicates += 1
    db.commit()
    return report


def list_unclaimed(db: Session, city: str | None = None) -> list[Company]:
    stmt = (
        select(Company)
        .where(Company.claimed.is_(False))
        .options(selectinload(Company.facilities))
        .order_by(Company.name)
    )
    if city:
        stmt = stmt.where(func.lower(Company.city) == city.strip().lower())
    return list(db.scalars(stmt))


def get_unclaimed(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise ServiceError(404, "Profile not found.")
    if company.claimed:
        raise ServiceError(404, "This profile has already been claimed.")
    return company


def public_listings(db: Session, company_ids: list[int]) -> list[Listing]:
    if not company_ids:
        return []
    return list(
        db.scalars(
            select(Listing)
            .join(Facility)
            .where(Facility.company_id.in_(company_ids), Listing.status == ListingStatus.unclaimed_public)
            .options(selectinload(Listing.material), selectinload(Listing.data_source), selectinload(Listing.facility))
            .order_by(Listing.id)
        )
    )


def email_domain(email: str) -> str:
    return email.rsplit("@", 1)[-1].strip().lower()


def normalise_domain(domain: str) -> str:
    d = domain.strip().lower().removeprefix("@")
    if not d or "." not in d or "@" in d or " " in d:
        raise ServiceError(422, "Enter a domain such as acme.co.in.")
    if d in FREE_EMAIL_DOMAINS:
        raise ServiceError(422, f"{d} is a personal email provider and cannot prove company ownership.")
    return d


def can_claim(company: Company, user: User) -> bool:
    if company.claim_approved_email and company.claim_approved_email.lower() == user.email.lower():
        return True
    return bool(company.email_domain) and email_domain(user.email) == company.email_domain


def set_claim_rules(db: Session, company_id: int, domain: str | None, approved_email: str | None) -> Company:
    """Admin action: set the company email domain and/or approve one user's email to claim."""
    company = get_unclaimed(db, company_id)
    company.email_domain = normalise_domain(domain) if domain else None
    company.claim_approved_email = approved_email.strip().lower() if approved_email else None
    db.commit()
    return company


def claim_profile(db: Session, company_id: int, user: User) -> Company:
    """Link the user to an unclaimed public company and hand its listings over as drafts."""
    company = db.get(Company, company_id, with_for_update=True)
    if company is None:
        raise ServiceError(404, "Profile not found.")
    if company.claimed:
        raise ServiceError(409, "This profile has already been claimed.")
    if not can_claim(company, user):
        raise ServiceError(
            403,
            "Your email domain does not match this company. Log in with your company email, or ask an admin to approve your claim.",
        )

    old_id = user.company_id
    others = 0
    if old_id is not None:
        in_use = db.scalar(
            select(func.count(Listing.id)).join(Facility).where(Facility.company_id == old_id)
        ) or db.scalar(select(func.count(Requirement.id)).join(Facility).where(Facility.company_id == old_id))
        if in_use:
            raise ServiceError(
                409, "Your current company already has listings or requirements, so it cannot be replaced by this profile."
            )
        others = db.scalar(select(func.count(User.id)).where(User.company_id == old_id, User.id != user.id)) or 0

    user.company_id = company.id
    company.claimed = True
    company.claim_approved_email = None
    db.execute(
        update(Listing)
        .where(Listing.status == ListingStatus.unclaimed_public, Listing.facility_id.in_(select(Facility.id).where(Facility.company_id == company.id)))
        .values(status=ListingStatus.draft)
    )
    db.flush()
    if old_id is not None and others == 0:
        # The placeholder company made at signup is now replaced; its facility cascades with it.
        db.execute(delete(Company).where(Company.id == old_id))
    db.commit()
    db.refresh(company)
    return company


# --- Company profile page (P14) -------------------------------------------------

RECENT_RATINGS = 20


def _avg(value: Any) -> float | None:
    return None if value is None else round(float(value), 2)


def company_profile(db: Session, company_id: int) -> CompanyProfile:
    """Any company's profile. A claimed company shows its active listings; an unclaimed one shows its public-record
    listings, which are never presented as active (code.md §4.3)."""
    company = db.scalar(select(Company).where(Company.id == company_id).options(selectinload(Company.facilities)))
    if company is None:
        raise ServiceError(404, "Company not found.")
    shown = ListingStatus.active if company.claimed else ListingStatus.unclaimed_public
    listings = list(
        db.scalars(
            select(Listing)
            .join(Facility)
            .where(Facility.company_id == company.id, Listing.status == shown)
            .options(selectinload(Listing.material), selectinload(Listing.data_source))
            .order_by(Listing.id)
        )
    )
    sources = {l.data_source.id: l.data_source for l in listings if l.data_source is not None}
    open_requirements = db.scalar(
        select(func.count(Requirement.id)).join(Facility).where(Facility.company_id == company.id, Requirement.status == RequirementStatus.open)
    ) or 0
    count, quality, timeliness, communication = db.execute(
        select(func.count(Rating.id), func.avg(Rating.quality), func.avg(Rating.timeliness), func.avg(Rating.communication)).where(
            Rating.to_company_id == company.id
        )
    ).one()
    ratings = db.scalars(
        select(Rating).where(Rating.to_company_id == company.id).order_by(Rating.created_at.desc(), Rating.id.desc()).limit(RECENT_RATINGS)
    )
    return CompanyProfile(
        company=CompanyRead.model_validate(company),
        facilities=[
            ProfileFacility(id=f.id, name=f.name, city=f.city, address=None if company.claimed else f.address)
            for f in sorted(company.facilities, key=lambda f: f.id)
        ],
        listings=[
            ProfileListing(
                id=l.id,
                title=l.title,
                material_name=l.material.name,
                material_category=l.material.category,
                quantity_tonnes_per_month=l.quantity_tonnes_per_month,
                price_per_tonne=l.price_per_tonne,
                composition_notes=read_composition(l.composition)[1],
                is_hazardous=l.is_hazardous,
                status=l.status,
                source=DataSourceRead.model_validate(l.data_source) if l.data_source else None,
            )
            for l in listings
        ],
        sources=[DataSourceRead.model_validate(s) for s in sources.values()],
        open_requirements=open_requirements,
        rating_summary=RatingSummary(count=count, quality=_avg(quality), timeliness=_avg(timeliness), communication=_avg(communication)),
        ratings=[ReceivedRating.model_validate(r) for r in ratings],
    )

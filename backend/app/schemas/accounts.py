from datetime import datetime
from typing import Any

from pydantic import EmailStr, Field, field_validator

from ..models.enums import ProducerScale, UserRole
from .common import GeoPoint, ORMModel, Phone


class CompanyBase(ORMModel):
    name: str = Field(min_length=2, max_length=255)
    industry: str | None = Field(default=None, max_length=160)
    city: str | None = Field(default=None, max_length=120)


class CompanyCreate(CompanyBase):
    pass


class CompanyRead(CompanyBase):
    id: int
    spcb_authorised: bool
    claimed: bool
    trust_score: float | None
    producer_scale: ProducerScale


class UserCreate(ORMModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole
    company_id: int | None = None


class UserRead(ORMModel):
    id: int
    email: EmailStr
    role: UserRole
    company_id: int | None
    created_at: datetime


class FacilityBase(ORMModel):
    name: str = Field(min_length=2, max_length=255)
    address: str | None = None
    city: str | None = Field(default=None, max_length=120)
    location: GeoPoint | None = None


class FacilityCreate(FacilityBase):
    company_id: int


class FacilityRead(FacilityBase):
    id: int
    company_id: int

    @field_validator("location", mode="before")
    @classmethod
    def _from_db(cls, v: Any) -> GeoPoint | None:
        return GeoPoint.from_db(v)


class ContactPhoneIn(ORMModel):
    contact_phone: Phone | None


class ContactPhoneOut(ORMModel):
    contact_phone: str | None

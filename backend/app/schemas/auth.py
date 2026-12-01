from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from .accounts import CompanyRead, FacilityRead, UserRead
from .common import GeoPoint, Phone


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    # Admin accounts are never created through public signup.
    role: Literal["supplier", "buyer"]
    company_name: str = Field(min_length=2, max_length=255)
    industry: str | None = Field(default=None, max_length=160)
    city: str = Field(min_length=2, max_length=120)
    facility_name: str | None = Field(default=None, max_length=255)
    facility_address: str = Field(min_length=5, max_length=500)
    location: GeoPoint
    # "micro_rural" = small producer / farmer group (suppliers only): simple listing form, no SDS needed.
    producer_scale: Literal["enterprise", "sme", "micro_rural"] = "enterprise"
    phone: Phone | None = None  # company contact phone; shared only after a quote is accepted

    @field_validator("industry", "facility_name", "phone", mode="before")
    @classmethod
    def blank_to_none(cls, v: object) -> object:
        return None if isinstance(v, str) and not v.strip() else v

    @model_validator(mode="after")
    def small_producers_supply(self) -> "SignupRequest":
        if self.producer_scale == "micro_rural" and self.role != "supplier":
            raise ValueError("Small producer accounts are for suppliers.")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class MeResponse(BaseModel):
    user: UserRead
    company: CompanyRead | None
    facility: FacilityRead | None


class AuthResponse(MeResponse):
    access_token: str
    token_type: Literal["bearer"] = "bearer"

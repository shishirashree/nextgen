from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..models.enums import TicketCategory, TicketStatus
from .common import Phone

FaqAudience = Literal["supplier", "buyer", "both"]


class FaqLink(BaseModel):
    label: str
    href: str


class FaqItem(BaseModel):
    id: str
    audience: FaqAudience
    topic: str
    question: str
    answer: str
    links: list[FaqLink] = []


class FaqFile(BaseModel):
    version: int
    items: list[FaqItem]


class TicketIn(BaseModel):
    category: TicketCategory
    subject: str = Field(min_length=3, max_length=200)
    message: str = Field(min_length=10, max_length=5000)

    @field_validator("category")
    @classmethod
    def not_callback(cls, v: TicketCategory) -> TicketCategory:
        if v == TicketCategory.callback:
            raise ValueError("Use “Request a callback” for a phone call.")
        return v


CallbackLanguage = Literal["en", "kn", "hi"]


class CallbackIn(BaseModel):
    """"Request a callback": open to everyone, logged in or not."""

    name: str = Field(min_length=2, max_length=120)
    phone: Phone
    preferred_language: CallbackLanguage
    preferred_time: str = Field(min_length=2, max_length=60)
    topic: str = Field(min_length=3, max_length=200)

    @field_validator("name", "preferred_time", "topic", mode="before")
    @classmethod
    def strip(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class CallbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: TicketStatus
    created_at: datetime


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category: TicketCategory
    subject: str
    message: str
    status: TicketStatus
    created_at: datetime


class AdminTicketOut(TicketOut):
    user_email: str | None  # null for a callback requested without logging in
    user_role: str | None
    company_name: str | None
    contact_name: str | None
    phone: str | None
    preferred_language: str | None
    preferred_time: str | None


AdminQueue = Literal["tickets", "callbacks"]

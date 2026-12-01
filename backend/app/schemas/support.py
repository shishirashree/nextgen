from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from ..models.enums import TicketCategory, TicketStatus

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


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category: TicketCategory
    subject: str
    message: str
    status: TicketStatus
    created_at: datetime


class AdminTicketOut(TicketOut):
    user_email: str
    user_role: str
    company_name: str | None

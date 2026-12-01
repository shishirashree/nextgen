from datetime import datetime

from geoalchemy2 import Geography, WKBElement
from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..db import Base
from .enums import ProducerScale, UserRole


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), index=True)
    industry: Mapped[str | None] = mapped_column(String(160))
    city: Mapped[str | None] = mapped_column(String(120), index=True)
    spcb_authorised: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    claimed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    trust_score: Mapped[float | None] = mapped_column(Float)
    # Claim rules for public (unclaimed) profiles, set by an admin.
    email_domain: Mapped[str | None] = mapped_column(String(255))
    claim_approved_email: Mapped[str | None] = mapped_column(String(255))
    # Shared with the other company only after a quote is accepted, like the login emails (code.md §5).
    contact_phone: Mapped[str | None] = mapped_column(String(20))
    producer_scale: Mapped[ProducerScale] = mapped_column(
        Enum(ProducerScale, name="producer_scale"), default=ProducerScale.enterprise, server_default=ProducerScale.enterprise.value
    )

    users: Mapped[list["User"]] = relationship(back_populates="company")
    facilities: Mapped[list["Facility"]] = relationship(back_populates="company")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[UserRole] = mapped_column(Enum(UserRole, name="user_role"))
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    company: Mapped[Company | None] = relationship(back_populates="users")


class Facility(Base):
    __tablename__ = "facilities"
    __table_args__ = (Index("ix_facilities_location_gist", "location", postgresql_using="gist"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    address: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str | None] = mapped_column(String(120), index=True)
    # Nullable: public records may lack coordinates; we never guess a location.
    location: Mapped[WKBElement | None] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False)
    )

    company: Mapped[Company] = relationship(back_populates="facilities")

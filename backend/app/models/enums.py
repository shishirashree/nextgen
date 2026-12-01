"""Enumerations shared by models and schemas. Stored as native PostgreSQL enums."""
import enum


class UserRole(str, enum.Enum):
    supplier = "supplier"
    buyer = "buyer"
    admin = "admin"


class ProducerScale(str, enum.Enum):
    enterprise = "enterprise"
    sme = "sme"
    micro_rural = "micro_rural"  # small producer / farmer group


class SourceType(str, enum.Enum):
    BRSR = "BRSR"
    SDS = "SDS"
    EC_REPORT = "EC_REPORT"
    KSPCB = "KSPCB"
    COMPANY = "COMPANY"


class ListingStatus(str, enum.Enum):
    unclaimed_public = "unclaimed_public"
    draft = "draft"
    active = "active"
    closed = "closed"


class RequirementStatus(str, enum.Enum):
    open = "open"
    closed = "closed"


class EnquiryStatus(str, enum.Enum):
    enquiry = "enquiry"
    quote = "quote"
    sample_test = "sample_test"
    terms_agreed = "terms_agreed"
    delivered = "delivered"
    cancelled = "cancelled"


class FreightBy(str, enum.Enum):
    buyer = "buyer"
    supplier = "supplier"


class QuoteStatus(str, enum.Enum):
    sent = "sent"
    accepted = "accepted"
    rejected = "rejected"


class DealStatus(str, enum.Enum):
    draft = "draft"
    agreed = "agreed"
    completed = "completed"
    cancelled = "cancelled"


class TicketCategory(str, enum.Enum):
    account = "account"
    listing = "listing"
    deal = "deal"
    bug = "bug"
    other = "other"
    callback = "callback"  # "Request a callback": the team phones the person back


class TicketStatus(str, enum.Enum):
    open = "open"
    resolved = "resolved"

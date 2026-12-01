"""Import every model so Base.metadata is complete (used by Alembic)."""
from .accounts import Company, Facility, User
from .catalogue import DataSource, Extraction, Listing, Material, Requirement, ReusePathway
from .deals import Alert, Deal, Enquiry, EnquiryRead, Meeting, Message, Quote, Rating
from .enums import (
    DealStatus,
    EnquiryStatus,
    FreightBy,
    ListingStatus,
    ProducerScale,
    QuoteStatus,
    RequirementStatus,
    SourceType,
    TicketCategory,
    TicketStatus,
    UserRole,
)
from .support import SupportTicket

__all__ = [
    "Alert",
    "Company",
    "DataSource",
    "Deal",
    "DealStatus",
    "Enquiry",
    "EnquiryRead",
    "EnquiryStatus",
    "Extraction",
    "Facility",
    "FreightBy",
    "Listing",
    "ListingStatus",
    "Material",
    "Meeting",
    "Message",
    "ProducerScale",
    "Quote",
    "QuoteStatus",
    "Rating",
    "Requirement",
    "RequirementStatus",
    "ReusePathway",
    "SourceType",
    "SupportTicket",
    "TicketCategory",
    "TicketStatus",
    "User",
    "UserRole",
]

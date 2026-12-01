"""Read an uploaded PDF/DOCX and ask the LLM for sourced fields (code.md §4.8).

The result is only a suggestion: it is stored with reviewed=false until the user confirms it.
Any value whose source snippet cannot be found verbatim in the document is dropped, so the
model cannot add values the document does not state.
"""
import io
import re
import uuid
import zipfile
from dataclasses import dataclass
from pathlib import Path

import docx
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Extraction, User
from ..schemas.extraction import STANDARD_PROPERTIES, Component, DocType, ExtractionFields, LLMExtraction, Sourced
from .errors import ServiceError
from .llm import call_llm_json

BACKEND_DIR = Path(__file__).resolve().parents[2]
MAX_DOCUMENT_CHARS = 120_000
DOCUMENT_TYPES = {".pdf": "pdf", ".docx": "docx"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".tif", ".tiff", ".bmp", ".heic"}

SYSTEM_PROMPT = """You extract data from industrial documents for a by-product marketplace.
Rules:
- Use ONLY what the document states. Never guess, infer, convert units, or fill from general knowledge.
- Every field is {"value": ..., "source_snippet": ...}. source_snippet must be copied EXACTLY, character for character,
  from the document (a short phrase or line, max 300 characters) and must contain the value.
- If the document does not state a field, set both value and source_snippet to null.
- Reply with one JSON object only, no commentary."""

PROMPT_TEMPLATE = """Extract these fields from the document below.

doc_type: one of SDS, TEST_REPORT, SPEC_SHEET, REQUIREMENT_SPEC, OTHER.
material_name, category (e.g. "Fly ash", "Foundry sand", "Spent acid"), physical_form (solid/powder/liquid/sludge... as stated).
composition: list of {{component, cas_no, percent_min, percent_max, source_snippet}}.
  A single value "40%" gives percent_min=40 and percent_max=40. "30-60%" gives 30 and 60. "<1%" gives percent_min=null, percent_max=1.
properties: object keyed by property name. Use these keys when stated: {standard}; add other stated properties with snake_case keys.
  Numeric value only when the document gives a plain number in the unit implied by the key (moisture_pct in %); otherwise keep the text, e.g. "2.6 g/cm3".
hazard_classification: the stated hazard classification text (e.g. GHS classes or "Not classified").
is_hazardous: true only if the document classifies the material as hazardous; false only if it explicitly says not hazardous or not classified.
quantity and unit: an amount of material stated in the document (e.g. 500 and "tonnes/month").
location_text: a site or address stated as where the material is generated or needed.

For an SDS: take composition from Section 3, properties from Section 9 and hazards from Section 2.

Return JSON matching this JSON Schema:
{schema}

<document>
{document}
</document>"""


@dataclass
class ExtractionOutcome:
    extraction: Extraction
    notes: list[str]


def _kind(filename: str) -> str:
    suffix = Path(filename).suffix.lower()
    if suffix in IMAGE_SUFFIXES:
        raise ServiceError(415, "Images can't be read yet. Please upload the document as a PDF.")
    if suffix not in DOCUMENT_TYPES:
        raise ServiceError(415, "Upload a PDF or Word (.docx) file.")
    return DOCUMENT_TYPES[suffix]


def extract_text(filename: str, data: bytes) -> str:
    """Plain text from a PDF or DOCX. Raises ServiceError with a user-facing message."""
    kind = _kind(filename)
    if kind == "pdf":
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted and not reader.decrypt(""):
                raise ServiceError(422, "This PDF is password-protected. Upload an unlocked copy.")
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except (PdfReadError, ValueError, KeyError) as e:
            raise ServiceError(422, "This PDF could not be read. It may be damaged.") from e
        if not text.strip():
            raise ServiceError(422, "No text found in this PDF. It may be a scanned image; upload a text-based PDF.")
        return text
    try:
        document = docx.Document(io.BytesIO(data))
    except (PackageNotFoundError, zipfile.BadZipFile, ValueError, KeyError) as e:
        raise ServiceError(422, "This Word file could not be read. Save it as .docx and try again.") from e
    lines = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            lines.append(" | ".join(cell.text for cell in row.cells))
    text = "\n".join(lines)
    if not text.strip():
        raise ServiceError(422, "This Word file has no text.")
    return text


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().casefold()


def verify_snippets(result: LLMExtraction, text: str) -> tuple[ExtractionFields, dict[str, str | None], list[str]]:
    """Keep only values whose snippet appears in the document. Returns values, snippets by key, and notes."""
    haystack = _norm(text)
    notes: list[str] = []
    snippets: dict[str, str | None] = {}

    def found(snippet: str | None) -> bool:
        return bool(snippet) and _norm(snippet) in haystack  # type: ignore[arg-type]

    def keep[T](key: str, f: Sourced[T]) -> T | None:
        if f.value is None or (isinstance(f.value, str) and not f.value.strip()):
            snippets[key] = None
            return None
        if not found(f.source_snippet):
            notes.append(f"{key}: removed because its source text was not found in the document.")
            snippets[key] = None
            return None
        snippets[key] = f.source_snippet
        return f.value

    composition: list[Component] = []
    for item in result.composition:
        if not found(item.source_snippet):
            notes.append(f"composition '{item.component}': removed because its source text was not found in the document.")
            continue
        try:
            component = Component(component=item.component, cas_no=item.cas_no, percent_min=item.percent_min, percent_max=item.percent_max)
        except ValueError:
            notes.append(f"composition '{item.component}': removed because its percentage range was invalid.")
            continue
        snippets[f"composition.{len(composition)}"] = item.source_snippet
        composition.append(component)

    properties: dict[str, str | float | bool | None] = {}
    for name, prop in result.properties.items():
        value = keep(f"properties.{name}", prop)
        if value is not None or name in STANDARD_PROPERTIES:
            properties[name] = value
    for name in STANDARD_PROPERTIES:
        properties.setdefault(name, None)
        snippets.setdefault(f"properties.{name}", None)

    quantity = keep("quantity", result.quantity)
    if quantity is not None and quantity < 0:
        notes.append("quantity: removed because it was negative.")
        quantity, snippets["quantity"] = None, None

    fields = ExtractionFields(
        doc_type=keep("doc_type", result.doc_type),
        material_name=keep("material_name", result.material_name),
        category=keep("category", result.category),
        physical_form=keep("physical_form", result.physical_form),
        composition=composition,
        properties=properties,
        hazard_classification=keep("hazard_classification", result.hazard_classification),
        is_hazardous=keep("is_hazardous", result.is_hazardous),
        quantity=quantity,
        unit=keep("unit", result.unit),
        location_text=keep("location_text", result.location_text),
    )
    return fields, snippets, notes


def build_prompt(text: str) -> tuple[str, list[str]]:
    notes = []
    if len(text) > MAX_DOCUMENT_CHARS:
        text = text[:MAX_DOCUMENT_CHARS]
        notes.append(f"Only the first {MAX_DOCUMENT_CHARS:,} characters of the document were read.")
    prompt = PROMPT_TEMPLATE.format(
        standard=", ".join(STANDARD_PROPERTIES),
        schema=LLMExtraction.model_json_schema(),
        document=text,
    )
    return prompt, notes


def _save_upload(filename: str, data: bytes) -> str:
    s = get_settings()
    folder = Path(s.upload_dir)
    folder = folder if folder.is_absolute() else BACKEND_DIR / folder
    try:
        folder.mkdir(parents=True, exist_ok=True)
        name = f"{uuid.uuid4().hex}{Path(filename).suffix.lower()}"
        (folder / name).write_bytes(data)
    except OSError as e:
        raise ServiceError(500, "Could not save the uploaded file on the server.") from e
    return f"{s.upload_dir.rstrip('/')}/{name}"


def extract_document(db: Session, user: User, filename: str, data: bytes) -> ExtractionOutcome:
    limit_mb = get_settings().max_upload_mb
    if len(data) > limit_mb * 1024 * 1024:
        raise ServiceError(413, f"File is larger than {limit_mb} MB.")
    if not data:
        raise ServiceError(422, "The uploaded file is empty.")

    text = extract_text(filename, data)
    prompt, notes = build_prompt(text)
    result = call_llm_json(prompt, LLMExtraction, system=SYSTEM_PROMPT)
    fields, snippets, verify_notes = verify_snippets(result, text)

    extraction = Extraction(
        uploaded_by=user.id,
        original_filename=Path(filename).name[:255],
        document_path=_save_upload(filename, data),
        doc_type=(fields.doc_type or DocType.OTHER).value,
        fields=fields.model_dump(mode="json"),
        source_snippets=snippets,
        reviewed=False,
    )
    db.add(extraction)
    db.commit()
    return ExtractionOutcome(extraction=extraction, notes=notes + verify_notes)


def get_own_extraction(db: Session, user: User, extraction_id: int) -> Extraction:
    extraction = db.scalar(select(Extraction).where(Extraction.id == extraction_id, Extraction.uploaded_by == user.id))
    if extraction is None:
        raise ServiceError(404, "Extraction not found.")
    return extraction


def confirm_extraction(db: Session, user: User, extraction_id: int, fields: ExtractionFields) -> Extraction:
    """Save the user's reviewed values. Original source snippets are kept unchanged."""
    extraction = get_own_extraction(db, user, extraction_id)
    extraction.fields = fields.model_dump(mode="json")
    extraction.doc_type = (fields.doc_type or DocType.OTHER).value
    extraction.reviewed = True
    db.commit()
    return extraction

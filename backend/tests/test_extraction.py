"""LLM JSON parsing and document extraction. The LLM is mocked here (tests only); documents are built in-test."""
import io
import json
from pathlib import Path

import docx
import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.config import get_settings
from app.schemas.extraction import LLMExtraction
from app.services import llm
from app.services.errors import ServiceError
from app.services.extraction import build_prompt, extract_text, verify_snippets
from app.services.llm import LLMError, call_llm_json, parse_llm_json
from tests.test_auth import signup_body

SDS_LINES = [
    "SAFETY DATA SHEET",
    "Product name: Test Slag Fines",
    "SECTION 2: Hazards identification",
    "Classification: Not classified as hazardous",
    "SECTION 3: Composition",
    "Silicon dioxide CAS 7631-86-9 30-40 %",
    "Iron oxide CAS 1309-37-1 < 5 %",
    "SECTION 9: Physical and chemical properties",
    "Physical state: Solid, granular",
    "pH: 9.5",
    "Moisture: 8 %",
]


def make_pdf(lines: list[str]) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(612, 792)
    font = DictionaryObject(
        {NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")}
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})}
    )
    body = "".join(f"({line.replace('(', '').replace(')', '')}) Tj T* " for line in lines)
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 11 Tf 14 TL 72 740 Td {body}ET".encode("latin-1"))
    page[NameObject("/Contents")] = writer._add_object(stream)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def make_docx(lines: list[str]) -> bytes:
    d = docx.Document()
    for line in lines:
        d.add_paragraph(line)
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def llm_reply(**overrides) -> str:
    """A well-formed model reply for the SDS above."""
    data = {
        "doc_type": {"value": "SDS", "source_snippet": "SAFETY DATA SHEET"},
        "material_name": {"value": "Test Slag Fines", "source_snippet": "Product name: Test Slag Fines"},
        "category": {"value": None, "source_snippet": None},
        "physical_form": {"value": "Solid, granular", "source_snippet": "Physical state: Solid, granular"},
        "composition": [
            {"component": "Silicon dioxide", "cas_no": "7631-86-9", "percent_min": 30, "percent_max": 40,
             "source_snippet": "Silicon dioxide CAS 7631-86-9 30-40 %"},
            {"component": "Iron oxide", "cas_no": "1309-37-1", "percent_min": None, "percent_max": 5,
             "source_snippet": "Iron oxide CAS 1309-37-1 < 5 %"},
        ],
        "properties": {
            "ph": {"value": 9.5, "source_snippet": "pH: 9.5"},
            "moisture_pct": {"value": 8, "source_snippet": "Moisture: 8 %"},
        },
        "hazard_classification": {"value": "Not classified as hazardous", "source_snippet": "Classification: Not classified as hazardous"},
        "is_hazardous": {"value": False, "source_snippet": "Not classified as hazardous"},
        "quantity": {"value": None, "source_snippet": None},
        "unit": {"value": None, "source_snippet": None},
        "location_text": {"value": None, "source_snippet": None},
    }  # fmt: skip
    data.update(overrides)
    return json.dumps(data)


# --- LLM JSON parsing -------------------------------------------------------


def test_parse_valid_llm_json_with_fence():
    parsed = parse_llm_json(f"```json\n{llm_reply()}\n```", LLMExtraction)
    assert parsed.material_name.value == "Test Slag Fines"
    assert parsed.composition[1].percent_max == 5 and parsed.composition[1].percent_min is None
    assert parsed.properties["ph"].value == 9.5


def test_parse_invalid_llm_json():
    with pytest.raises(LLMError, match="not valid JSON"):
        parse_llm_json('{"doc_type": {"value": "SDS",', LLMExtraction)
    with pytest.raises(LLMError, match="did not contain a JSON object"):
        parse_llm_json("Sorry, I cannot help with that.", LLMExtraction)
    with pytest.raises(LLMError, match="expected format"):
        parse_llm_json(llm_reply(doc_type={"value": "INVOICE", "source_snippet": "x"}), LLMExtraction)
    with pytest.raises(LLMError, match="expected format"):
        parse_llm_json(llm_reply(composition=[{"component": "Silica", "percent_max": 140}]), LLMExtraction)


@pytest.fixture()
def fake_llm(monkeypatch):
    """Replace the raw provider call with queued replies; records how often it was called."""
    calls: list[str] = []
    replies: list[str | LLMError] = []

    def complete(system: str, prompt: str, schema=None) -> str:
        calls.append(prompt)
        reply = replies.pop(0)
        if isinstance(reply, LLMError):
            raise reply
        return reply

    monkeypatch.setattr(llm, "_complete", complete)
    return calls, replies


def test_call_llm_json_retries_once_then_succeeds(fake_llm):
    calls, replies = fake_llm
    replies += ["not json", llm_reply()]
    assert call_llm_json("p", LLMExtraction).doc_type.value == "SDS"
    assert len(calls) == 2


def test_call_llm_json_gives_up_after_one_retry(fake_llm):
    calls, replies = fake_llm
    replies += ["{}garbage", LLMError(504, "The AI service took too long to respond.")]
    with pytest.raises(LLMError) as e:
        call_llm_json("p", LLMExtraction)
    assert e.value.status_code == 504 and len(calls) == 2


def test_missing_llm_config_is_not_retried(monkeypatch):
    monkeypatch.setattr(get_settings(), "llm_api_key", None)
    with pytest.raises(LLMError) as e:
        call_llm_json("p", LLMExtraction)
    assert e.value.status_code == 503 and "LLM_API_KEY" in e.value.detail


# --- Text extraction and snippet checks ------------------------------------


def test_extract_text_pdf_and_docx():
    assert "Silicon dioxide CAS 7631-86-9" in extract_text("sds.PDF", make_pdf(SDS_LINES))
    assert "pH: 9.5" in extract_text("sds.docx", make_docx(SDS_LINES))


@pytest.mark.parametrize(
    ("name", "data", "status", "text"),
    [
        ("photo.jpg", b"\xff\xd8\xff", 415, "upload the document as a PDF"),
        ("notes.txt", b"hello", 415, "PDF or Word"),
        ("broken.pdf", b"%PDF-1.4 nonsense", 422, "could not be read"),
        ("scan.pdf", None, 422, "scanned image"),
        ("broken.docx", b"not a zip", 422, "could not be read"),
    ],
)
def test_extract_text_errors(name, data, status, text):
    if data is None:
        data = make_pdf([])
    with pytest.raises(ServiceError) as e:
        extract_text(name, data)
    assert e.value.status_code == status and text in e.value.detail


def test_verify_snippets_drops_unsourced_values():
    text = extract_text("sds.pdf", make_pdf(SDS_LINES))
    result = parse_llm_json(
        llm_reply(
            category={"value": "Slag", "source_snippet": "Category: Slag"},  # not in the document
            unit={"value": "t", "source_snippet": None},
        ),
        LLMExtraction,
    )
    result.composition.append(result.composition[0].model_copy(update={"component": "Lime", "source_snippet": "CaO 10 %"}))
    fields, snippets, notes = verify_snippets(result, text)

    assert fields.material_name == "Test Slag Fines" and snippets["material_name"] == "Product name: Test Slag Fines"
    assert fields.category is None and snippets["category"] is None
    assert fields.unit is None
    assert [c.component for c in fields.composition] == ["Silicon dioxide", "Iron oxide"]
    assert snippets["composition.1"] == "Iron oxide CAS 1309-37-1 < 5 %"
    assert fields.is_hazardous is False
    assert fields.properties["ph"] == 9.5 and fields.properties["density"] is None
    assert any(n.startswith("category:") for n in notes) and any("Lime" in n for n in notes)


def test_build_prompt_truncates_long_documents():
    prompt, notes = build_prompt("x" * 130_000)
    assert "Section 3" in prompt and notes and "120,000" in notes[0]


# --- Endpoints --------------------------------------------------------------


def test_extract_and_confirm_endpoints(client, fake_llm, monkeypatch, tmp_path: Path):
    calls, replies = fake_llm
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    pdf = make_pdf(SDS_LINES)

    assert client.post("/extract", files={"file": ("sds.pdf", pdf, "application/pdf")}).status_code == 401
    assert client.post("/auth/signup", json=signup_body("supplier", "x1@example.com")).status_code == 201

    r = client.post("/extract", files={"file": ("photo.png", b"\x89PNG", "image/png")})
    assert r.status_code == 415 and "PDF" in r.json()["detail"]

    replies.append(llm_reply())
    r = client.post("/extract", files={"file": ("sds.pdf", pdf, "application/pdf")})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["reviewed"] is False and body["doc_type"] == "SDS" and body["original_filename"] == "sds.pdf"
    assert body["fields"]["composition"][0]["percent_min"] == 30
    assert body["source_snippets"]["properties.ph"] == "pH: 9.5"
    assert body["fields"]["category"] is None
    saved = list(tmp_path.iterdir())
    assert len(saved) == 1 and saved[0].read_bytes() == pdf and len(calls) == 1

    edited = {**body["fields"], "category": "Slag"}
    edited["composition"][0]["percent_min"] = 50  # > percent_max 40
    assert client.put(f"/extractions/{body['id']}", json=edited).status_code == 422
    edited["composition"][0]["percent_min"] = 30
    r = client.put(f"/extractions/{body['id']}", json=edited)
    assert r.status_code == 200 and r.json()["reviewed"] is True and r.json()["fields"]["category"] == "Slag"
    assert r.json()["source_snippets"]["properties.ph"] == "pH: 9.5"  # evidence kept

    client.cookies.clear()
    assert client.post("/auth/signup", json=signup_body("buyer", "x2@example.com")).status_code == 201
    assert client.get(f"/extractions/{body['id']}").status_code == 404  # not the owner


def test_extract_reports_llm_failure(client, fake_llm, monkeypatch, tmp_path: Path):
    _, replies = fake_llm
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    client.post("/auth/signup", json=signup_body("buyer", "x3@example.com"))
    replies += ["no", "still no"]
    r = client.post("/extract", files={"file": ("spec.docx", make_docx(SDS_LINES), "application/octet-stream")})
    assert r.status_code == 502 and "JSON" in r.json()["detail"]
    assert list(tmp_path.iterdir()) == []  # nothing saved when extraction fails

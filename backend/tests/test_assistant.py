"""P17: SymbioGuide chatbot. The LLM is mocked (tests only); refusals, links and limits are checked here."""
import json
from datetime import UTC, datetime, timedelta

import pytest

from app.models import UserRole
from app.schemas.assistant import Action
from app.services import assistant, llm
from app.services.assistant import OwnData, allowed_href, clean_actions, limit_words, refusal_topic, take_message
from app.services.errors import ServiceError
from app.services.llm import LLMError
from tests.test_listings import facility_id, signup
from tests.test_public_profiles import _admin_token
from tests.test_requirements import need


@pytest.fixture()
def fake_llm(monkeypatch):
    calls: list[tuple[str, str]] = []
    replies: list[str | LLMError] = []

    def complete(system: str, prompt: str, schema=None) -> str:
        calls.append((system, prompt))
        reply = replies.pop(0)
        if isinstance(reply, LLMError):
            raise reply
        return reply

    monkeypatch.setattr(llm, "_complete", complete)
    assistant._sent.clear()
    yield calls, replies
    assistant._sent.clear()


def ask(client, headers, message: str, **extra):
    return client.post("/assistant/chat", json={"message": message, **extra}, headers=headers)


def test_refusal_topics():
    assert refusal_topic("Is this material safe for my process?") == "safety"
    assert refusal_topic("Is fly ash compatible with my kiln?") == "safety"
    assert refusal_topic("ಈ ವಸ್ತು ಸುರಕ್ಷಿತವೇ?") == "safety"
    assert refusal_topic("Is it legal to store this ash?") == "legal"
    assert refusal_topic("What price should I charge for slag?") == "price"
    assert refusal_topic("Should I accept this quote?") == "price"
    for fine in ("Is my data safe?", "How is delivered cost calculated?", "What are the hazardous rules?", "How do I add a listing?"):
        assert refusal_topic(fine) is None, fine


def test_safety_question_is_refused_without_calling_the_llm(client, fake_llm):
    calls, _ = fake_llm
    buyer = signup(client, "buyer", "g1@example.com")
    r = ask(client, buyer, "Is this material safe for my process?")
    body = r.json()
    assert r.status_code == 200 and body["refused"] is True
    assert "can't advise whether a material is safe" in body["reply"]
    assert body["actions"] == [{"label": "Help centre", "href": "/help"}]
    assert ask(client, buyer, "Is this material safe for my process?", language="kn").json()["reply"] == assistant.REFUSALS["safety"]["kn"]
    assert calls == []


def test_allowed_href():
    own = OwnData(company_id=7, requirement_ids={3}, listing_ids={4}, enquiry_ids={5})
    buyer, supplier = UserRole.buyer, UserRole.supplier
    for good in ("/buyer", "/buyer?tab=matches", "/buyer/requirements/new", "/buyer/requirements/3/matches", "/buyer/requirements/3/edit",
                 "/deals/5", "/deals/5/summary", "/help", "/help#contact", "/profile", "/profile/7"):  # fmt: skip
        assert allowed_href(good, buyer, own), good
    for bad in ("https://evil.example/buyer", "//evil.example", "javascript:alert(1)", "buyer", "/supplier", "/supplier/listings/new",
                "/buyer?tab=nearby", "/buyer?tab=matches&x=1", "/buyer/requirements/9/matches", "/deals/9", "/profile/8",
                "/admin/support", "/help#other", "/help?q=1", "/buyer/requirements/new#x", "/nowhere"):  # fmt: skip
        assert not allowed_href(bad, buyer, own), bad
    assert allowed_href("/supplier?tab=nearby", supplier, own) and allowed_href("/supplier/listings/4", supplier, own)
    assert not allowed_href("/supplier/listings/5", supplier, own) and not allowed_href("/buyer/requirements/3/matches", supplier, own)


def test_clean_actions_and_word_limit():
    own = OwnData()
    actions = [Action(label="Open", href="/nope"), Action(label=" Help ", href="/help"), Action(label="Again", href="/help"),
               Action(label="", href="/profile"), Action(label="New", href="/buyer/requirements/new"), Action(label="Ticket", href="/help#contact"),
               Action(label="Profiles", href="/profile")]  # fmt: skip
    assert [(a.label, a.href) for a in clean_actions(actions, UserRole.buyer, own)] == [
        ("Help", "/help"),
        ("New", "/buyer/requirements/new"),
        ("Ticket", "/help#contact"),
    ]
    assert limit_words("one two three", 3) == "one two three"
    assert limit_words("one two three four", 3) == "one two three…"


def test_invalid_hrefs_are_dropped_and_context_is_own_data_only(client, fake_llm):
    calls, replies = fake_llm
    buyer = signup(client, "buyer", "g2@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    other = signup(client, "buyer", "g2-other@example.com")
    other_rid = client.post("/requirements", json=need(facility_id(client, other), material_name="Copper slag"), headers=other).json()["id"]

    replies.append(json.dumps({
        "reply": "Your fly ash requirement has matches. " + "word " * 130,
        "actions": [
            {"label": "See matches", "href": f"/buyer/requirements/{rid}/matches"},
            {"label": "Their matches", "href": f"/buyer/requirements/{other_rid}/matches"},
            {"label": "Phishing", "href": "https://evil.example/login"},
            {"label": "Supplier page", "href": "/supplier?tab=nearby"},
            {"label": "Admin", "href": "/admin/support"},
        ],
        "unsure": False,
    }))  # fmt: skip
    body = ask(client, buyer, "Where are my matches?", page="/buyer?tab=requirements").json()
    assert body["actions"] == [{"label": "See matches", "href": f"/buyer/requirements/{rid}/matches"}]
    assert len(body["reply"].split()) == assistant.MAX_WORDS and body["reply"].endswith("…")
    assert body["suggest_ticket"] is False and body["refused"] is False and body["remaining_this_hour"] == 19

    system, prompt = calls[0]
    assert '"current_page": "/buyer"' in system and '"requirements": 1' in system and f'"id": {rid}' in system
    assert "Copper slag" not in system and "g2-other" not in system  # never another user's data
    assert "post-requirement" in system and "add-listing" not in system  # buyer FAQ only
    assert prompt.endswith("Where are my matches?")


def test_unsure_and_llm_failure_offer_a_ticket(client, fake_llm):
    _, replies = fake_llm
    supplier = signup(client, "supplier", "g3@example.com")
    replies.append(json.dumps({"reply": "I'm not sure. Please raise a ticket.", "actions": [{"label": "Contact support", "href": "/help#contact"}], "unsure": True}))
    body = ask(client, supplier, "Why was my GST rejected?", language="hi").json()
    assert body["suggest_ticket"] is True and body["actions"] == [{"label": "Contact support", "href": "/help#contact"}]

    replies += [LLMError(502, "Could not reach the AI service."), LLMError(502, "Could not reach the AI service.")]
    body = ask(client, supplier, "How do I add a listing?", language="hi").json()
    assert body["reply"] == assistant.UNAVAILABLE["hi"] and body["suggest_ticket"] is True

    replies.append(json.dumps({"reply": "", "actions": []}))
    assert ask(client, supplier, "Hello", language="kn").json()["reply"] == assistant.NOT_SURE["kn"]


def test_rate_limit_twenty_per_hour(client, fake_llm):
    buyer = signup(client, "buyer", "g4@example.com")
    for _ in range(assistant.RATE_LIMIT):
        assert ask(client, buyer, "Is this material safe for my process?").status_code == 200
    r = ask(client, buyer, "Is this material safe for my process?")
    assert r.status_code == 429 and "20 messages" in r.json()["detail"]

    start = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)
    for i in range(assistant.RATE_LIMIT):
        take_message(-1, start + timedelta(minutes=i))
    with pytest.raises(ServiceError) as e:
        take_message(-1, start + timedelta(minutes=30))
    assert e.value.status_code == 429 and "Try again in 30 min" in e.value.detail
    assert take_message(-1, start + timedelta(minutes=60)) == 0  # the first message has aged out


def test_chat_is_for_suppliers_and_buyers_only(client, db, fake_llm):
    admin = {"Authorization": f"Bearer {_admin_token(client, db)}"}
    assert ask(client, admin, "Hello").status_code == 403
    assert client.post("/assistant/chat", json={"message": "Hello"}).status_code == 401
    buyer = signup(client, "buyer", "g5@example.com")
    assert ask(client, buyer, "").status_code == 422
    assert ask(client, buyer, "Hi", language="fr").status_code == 422

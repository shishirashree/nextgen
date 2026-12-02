"""P16: AI Match Advisor. The LLM is mocked (tests only); its replies are checked against the input numbers."""
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models import User
from app.schemas.advisor import AdvisorInput, AdvisorOption, LLMAdvice
from app.services import advisor, llm
from app.services.advisor import numbers_in, validate
from app.services.llm import LLMError
from tests.test_listings import facility_id, signup
from tests.test_matching import fly_ash_listing, move
from tests.test_requirements import need


def option(n: int, listing_id: int, **overrides) -> AdvisorOption:
    body = dict(
        option=n,
        listing_id=listing_id,
        score=89,
        reasons=["Same material: Fly ash", "Quantity 400 t/month covers 80% of need", "SiO2 not provided — verify"],
        material_price_per_tonne=Decimal("500.00"),
        freight_per_tonne=Decimal("120.50"),
        delivered_per_tonne=Decimal("620.50"),
        road_km=Decimal("60.3"),
        road_km_estimated=False,
        quantity_tonnes_per_month=Decimal("400"),
        missing_spec_fields=["SiO2"],
        is_hazardous=False,
        trust_score=None,
    )
    body.update(overrides)
    return AdvisorOption(**body)


FACTS = AdvisorInput(
    need_tonnes_per_month=Decimal("500"),
    max_price_per_tonne=None,
    freight_rate_per_tonne_km=Decimal("2"),
    options=[option(1, 11), option(2, 12, delivered_per_tonne=None, material_price_per_tonne=None)],
)
NAMES = {11: "Alpha Ltd", 12: "Beta Ltd"}


def test_numbers_in_ignores_chemical_formulas_and_reads_commas():
    assert numbers_in("SiO2 at ₹1,200.50 per tonne, 80% and CO2") == {1200.5, 80.0}


def test_hallucinated_number_is_dropped_but_true_numbers_kept():
    reply = LLMAdvice(
        best_pick_listing_id=11,
        summary="Option 1 is delivered at ₹620.50 / tonne and covers 80% of need.",
        per_option=[
            {
                "listing_id": 11,
                "pros": ["Delivered ₹620.50 / tonne", "Saves ₹45,000 a month"],  # 45,000 was never given
                "cons": ["SiO2 not provided"],
                "next_step": "Ask for a test report",
            }
        ],
        questions_to_ask_supplier=["Can you supply 500 t/month?", "Is 700 t/month possible?"],  # 700 is invented
    )
    advice = validate(reply, FACTS, NAMES)
    assert advice.summary == "Option 1 is delivered at ₹620.50 / tonne and covers 80% of need."
    assert advice.best_pick_listing_id == 11
    assert advice.per_option[0].pros == ["Delivered ₹620.50 / tonne"]
    assert advice.per_option[0].company_name == "Alpha Ltd" and advice.per_option[0].option == 1
    assert advice.questions_to_ask_supplier == ["Can you supply 500 t/month?"]
    assert advice.dropped == 2


def test_summary_with_new_number_or_too_long_is_dropped():
    made_up = validate(LLMAdvice(summary="Option 1 costs ₹621 / tonne delivered."), FACTS, NAMES)  # rounded: a new number
    assert made_up.summary is None and made_up.dropped == 1
    long = validate(LLMAdvice(summary=" ".join(["word"] * 81)), FACTS, NAMES)
    assert long.summary is None


def test_fake_listing_id_is_dropped():
    reply = LLMAdvice(
        best_pick_listing_id=99,
        per_option=[{"listing_id": 99, "pros": ["Cheap"]}, {"listing_id": 12, "cons": ["Price on request"]}, {"listing_id": 12, "pros": ["dup"]}],
    )
    advice = validate(reply, FACTS, NAMES)
    assert advice.best_pick_listing_id is None
    assert [o.listing_id for o in advice.per_option] == [12]
    assert advice.dropped == 3  # best pick, fake option, duplicate option


# --- Endpoint ---------------------------------------------------------------------


@pytest.fixture()
def fake_llm(monkeypatch):
    calls: list[str] = []
    replies: list[str | LLMError] = []

    def complete(system: str, prompt: str, schema=None) -> str:
        calls.append(prompt)
        reply = replies.pop(0)
        if isinstance(reply, LLMError):
            raise reply
        return reply

    monkeypatch.setattr(llm, "_complete", complete)
    advisor._cache.clear()
    yield calls, replies
    advisor._cache.clear()


def setup_match(client, db, tag: str):
    buyer = signup(client, "buyer", f"{tag}-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    supplier = signup(client, "supplier", f"{tag}-s@example.com")
    sfid = facility_id(client, supplier)
    move(db, sfid, 12.30, 76.65)
    lid = client.post("/listings", json=fly_ash_listing(sfid, price_per_tonne="500"), headers=supplier).json()["id"]
    return buyer, supplier, sfid, rid, lid


def test_advice_uses_card_numbers_and_is_cached(client, db, no_osrm, fake_llm):
    calls, replies = fake_llm
    buyer, supplier, sfid, rid, lid = setup_match(client, db, "ad1")
    card = client.get(f"/requirements/{rid}/matches", headers=buyer).json()["matches"][0]
    delivered = card["cost"]["delivered_per_tonne"]

    replies.append(json.dumps({
        "best_pick_listing_id": lid,
        "summary": f"Option 1 is delivered at ₹{delivered} / tonne. SiO2 is required but check the test report.",
        "per_option": [{"listing_id": lid, "pros": [f"Delivered ₹{delivered} / tonne"], "cons": [], "next_step": "Request a quote"}],
        "questions_to_ask_supplier": ["Can you share a recent test report?"],
    }))  # fmt: skip
    out = client.get(f"/requirements/{rid}/advice", headers=buyer).json()
    advice = out["advice"]
    assert advice["best_pick_listing_id"] == lid and advice["dropped"] == 0
    assert advice["summary"].startswith(f"Option 1 is delivered at ₹{delivered}")
    assert advice["per_option"][0]["company_name"] == card["company_name"]

    sent = calls[0]
    assert card["company_name"] not in sent  # only numbers and reasons go to the LLM
    assert '"listing_id": ' + str(lid) in sent and delivered in sent

    client.get(f"/requirements/{rid}/advice", headers=buyer)
    assert len(calls) == 1  # cached

    # Matches change (a new listing) → regenerated.
    client.post("/listings", json=fly_ash_listing(sfid, price_per_tonne="450"), headers=supplier)
    replies.append(json.dumps({"summary": "Two options to compare."}))
    assert client.get(f"/requirements/{rid}/advice", headers=buyer).json()["advice"]["summary"] == "Two options to compare."
    assert len(calls) == 2


def test_cache_expires_after_ten_minutes(client, db, no_osrm, fake_llm):
    calls, replies = fake_llm
    buyer, _, _, rid, _ = setup_match(client, db, "ad2")
    replies += [json.dumps({"summary": "First."}), json.dumps({"summary": "Second."})]
    me = db.scalar(select(User).where(User.email == "ad2-b@example.com"))
    start = datetime.now(UTC)
    assert advisor.advise(db, me, rid, now=start).advice.summary == "First."
    assert advisor.advise(db, me, rid, now=start + timedelta(minutes=9)).advice.summary == "First."
    assert advisor.advise(db, me, rid, now=start + timedelta(minutes=11)).advice.summary == "Second."
    assert len(calls) == 2


def test_llm_failure_hides_advice_but_matches_still_work(client, db, no_osrm, fake_llm):
    _, replies = fake_llm
    buyer, supplier, _, rid, _ = setup_match(client, db, "ad3")
    replies += [LLMError(502, "Could not reach the AI service."), LLMError(502, "Could not reach the AI service.")]
    r = client.get(f"/requirements/{rid}/advice", headers=buyer)
    assert r.status_code == 200 and r.json()["advice"] is None and "AI service" in r.json()["unavailable_reason"]
    assert client.get(f"/requirements/{rid}/matches", headers=buyer).status_code == 200

    replies += ["not json at all", "still not json"]
    assert client.get(f"/requirements/{rid}/advice", headers=buyer).json()["advice"] is None

    replies.append(json.dumps({"summary": "Option 1 saves ₹99,999.", "per_option": [{"listing_id": 424242}]}))
    out = client.get(f"/requirements/{rid}/advice", headers=buyer).json()
    assert out["advice"] is None and "number checks" in out["unavailable_reason"]  # nothing survived the checks

    assert client.get(f"/requirements/{rid}/advice", headers=supplier).status_code == 403


def test_no_matches_means_no_llm_call(client, fake_llm):
    calls, _ = fake_llm
    buyer = signup(client, "buyer", "ad4-b@example.com")
    rid = client.post("/requirements", json=need(facility_id(client, buyer)), headers=buyer).json()["id"]
    out = client.get(f"/requirements/{rid}/advice", headers=buyer).json()
    assert out["advice"] is None and calls == []
    assert client.get("/requirements/999999/advice", headers=buyer).status_code == 404

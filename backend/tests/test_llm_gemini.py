"""Gemini provider in services/llm.py, against an httpx MockTransport (a test double here only; the app code is unchanged)."""
import json

import httpx2
import pytest
from pydantic import BaseModel

from app.config import get_settings
from app.services import llm
from app.services.llm import LLMError, call_llm_json, gemini_text


class Tiny(BaseModel):
    ok: bool
    word: str


def reply(text: str = '{"ok": true, "word": "hi"}', finish: str = "STOP", **extra) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}], **extra}


@pytest.fixture()
def gemini(monkeypatch):
    """Gemini settings plus a MockTransport client. Set `state["handler"]` to answer requests; `state["calls"]` records them."""
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setenv("LLM_MODEL", "gemini-test")
    get_settings.cache_clear()
    state: dict = {"calls": [], "handler": lambda request: httpx2.Response(200, json=reply())}

    def handle(request: httpx2.Request) -> httpx2.Response:
        state["calls"].append(request)
        return state["handler"](request)

    monkeypatch.setattr(llm, "_gemini_client", lambda timeout: httpx2.Client(transport=httpx2.MockTransport(handle), timeout=timeout))
    yield state
    get_settings.cache_clear()


def test_success_returns_validated_model_and_sends_schema(gemini):
    assert call_llm_json("Say hi", Tiny, system="Be brief.") == Tiny(ok=True, word="hi")
    request = gemini["calls"][0]
    assert request.url.path.endswith("/models/gemini-test:generateContent")
    assert "key=" not in str(request.url) and request.headers["x-goog-api-key"] == "test-key"  # key in a header, never the URL
    body = json.loads(request.content)
    assert body["systemInstruction"] == {"parts": [{"text": "Be brief."}]}
    config = body["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["responseJsonSchema"]["properties"].keys() == {"ok", "word"}


@pytest.mark.parametrize(
    "status, error",
    [
        (400, {"code": 400, "message": "API key not valid. Please pass a valid API key.", "status": "INVALID_ARGUMENT", "details": [{"reason": "API_KEY_INVALID"}]}),
        (403, {"code": 403, "message": "Permission denied.", "status": "PERMISSION_DENIED"}),
    ],
)
def test_bad_key_is_a_config_error_without_retry(gemini, status, error):
    gemini["handler"] = lambda request: httpx2.Response(status, json={"error": error})
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 503 and e.value.detail.startswith("LLM key invalid")
    assert len(gemini["calls"]) == 1  # 503 = configuration: no second attempt


def test_other_400_is_not_reported_as_a_bad_key(gemini):
    gemini["handler"] = lambda request: httpx2.Response(400, json={"error": {"message": "Invalid JSON payload.", "status": "INVALID_ARGUMENT"}})
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 502 and "key" not in e.value.detail


def test_rate_limit_retries_once_then_reports(gemini):
    gemini["handler"] = lambda request: httpx2.Response(429, json={"error": {"status": "RESOURCE_EXHAUSTED"}})
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 502 and "rate-limiting" in e.value.detail
    assert len(gemini["calls"]) == 2


def test_rate_limit_then_success(gemini):
    answers = [httpx2.Response(429, json={}), httpx2.Response(200, json=reply())]
    gemini["handler"] = lambda request: answers.pop(0)
    assert call_llm_json("hi", Tiny).ok is True


def test_timeout(gemini):
    def slow(request):
        raise httpx2.ReadTimeout("timed out", request=request)

    gemini["handler"] = slow
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 504


def test_unreachable(gemini):
    def down(request):
        raise httpx2.ConnectError("refused", request=request)

    gemini["handler"] = down
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 502 and "reach" in e.value.detail


def test_invalid_json_in_reply(gemini):
    gemini["handler"] = lambda request: httpx2.Response(200, json=reply(text='{"ok": tru'))
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 502 and "valid JSON" in e.value.detail


def test_reply_not_matching_schema(gemini):
    gemini["handler"] = lambda request: httpx2.Response(200, json=reply(text='{"ok": true}'))
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert "expected format" in e.value.detail


def test_unreadable_body(gemini):
    gemini["handler"] = lambda request: httpx2.Response(200, content=b"<html>proxy error</html>")
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert "unreadable" in e.value.detail


@pytest.mark.parametrize(
    "data, msg",
    [
        ({"promptFeedback": {"blockReason": "SAFETY"}}, "declined"),
        (reply(finish="SAFETY"), "declined"),
        ({"candidates": []}, "no answer"),
        (reply(text="  "), "empty"),
        (reply(finish="MAX_TOKENS"), "cut off"),
    ],
)
def test_blocked_or_empty_reply(gemini, data, msg):
    gemini["handler"] = lambda request: httpx2.Response(200, json=data)
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 502 and msg in e.value.detail


def test_gemini_text_skips_thought_parts():
    data = {"candidates": [{"content": {"parts": [{"text": "plan", "thought": True}, {"text": '{"a":'}, {"text": " 1}"}]}, "finishReason": "STOP"}]}
    assert gemini_text(data) == '{"a": 1}'


def test_missing_key_never_calls_out(gemini, monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "")
    get_settings.cache_clear()
    with pytest.raises(LLMError) as e:
        call_llm_json("hi", Tiny)
    assert e.value.status_code == 503 and gemini["calls"] == []

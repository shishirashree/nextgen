"""The only place the app talks to an LLM (code.md §2). Provider, key and model come from .env."""
import json
import logging
import re

import anthropic
import httpx2
from pydantic import BaseModel, ValidationError

from ..config import get_settings
from .errors import ServiceError

log = logging.getLogger(__name__)

MAX_OUTPUT_TOKENS = 16000
SUPPORTED_PROVIDERS = ("anthropic", "gemini")
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


class LLMError(ServiceError):
    """The LLM is not configured, unreachable, or returned unusable output."""


def parse_llm_json[T: BaseModel](text: str, schema: type[T]) -> T:
    """Parse model output as JSON and validate it. Tolerates a ```json fence around the object."""
    cleaned = _FENCE.sub("", text.strip())
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1:
        raise LLMError(502, "The AI response did not contain a JSON object.")
    try:
        data = json.loads(cleaned[start : end + 1] if end > start else cleaned[start:])
    except json.JSONDecodeError as e:
        raise LLMError(502, f"The AI response was not valid JSON ({e.msg}).") from e
    try:
        return schema.model_validate(data)
    except ValidationError as e:
        first = e.errors()[0]
        where = ".".join(str(p) for p in first["loc"]) or "response"
        raise LLMError(502, f"The AI response did not match the expected format ({where}: {first['msg']}).") from e


def _complete(system: str, prompt: str, schema: type[BaseModel] | None = None) -> str:
    """One raw completion from the configured provider. Raises LLMError on any failure.
    `schema` is passed to providers that can constrain their output to it (Gemini); the reply is validated either way."""
    s = get_settings()
    if not s.llm_api_key or not s.llm_model:
        raise LLMError(503, "AI features are not set up: add LLM_API_KEY and LLM_MODEL to .env.")
    provider = (s.llm_provider or "").lower()
    if provider not in SUPPORTED_PROVIDERS:
        raise LLMError(503, f"LLM_PROVIDER '{s.llm_provider}' is not supported. Use one of: {', '.join(SUPPORTED_PROVIDERS)}.")
    if provider == "gemini":
        return _complete_gemini(s.llm_api_key, s.llm_model, s.llm_timeout_seconds, system, prompt, schema)
    return _complete_anthropic(s.llm_api_key, s.llm_model, s.llm_timeout_seconds, system, prompt)


def _complete_anthropic(key: str, model: str, timeout: float, system: str, prompt: str) -> str:
    client = anthropic.Anthropic(api_key=key, timeout=timeout, max_retries=0)
    try:
        with client.messages.stream(
            model=model,
            max_tokens=MAX_OUTPUT_TOKENS,
            system=system,
            messages=[{"role": "user", "content": prompt}],
        ) as stream:
            message = stream.get_final_message()
    except anthropic.APITimeoutError as e:
        raise LLMError(504, "The AI service took too long to respond.") from e
    except anthropic.APIConnectionError as e:
        raise LLMError(502, "Could not reach the AI service.") from e
    except anthropic.APIStatusError as e:
        if e.status_code in (401, 403):
            raise LLMError(503, "The AI service rejected the API key. Check LLM_API_KEY.") from e
        raise LLMError(502, f"The AI service returned an error ({e.status_code}).") from e

    if message.stop_reason == "refusal":
        raise LLMError(502, "The AI service declined to process this document.")
    if message.stop_reason == "max_tokens":
        raise LLMError(502, "The AI response was cut off before it finished.")
    return "".join(block.text for block in message.content if block.type == "text")


def gemini_text(data: dict) -> str:
    """Text of a Gemini generateContent reply, or LLMError for a blocked, cut-off or empty one."""
    if (data.get("promptFeedback") or {}).get("blockReason"):
        raise LLMError(502, "The AI service declined to process this document.")
    candidates = data.get("candidates") or []
    if not candidates:
        raise LLMError(502, "The AI service returned no answer.")
    first = candidates[0]
    reason = first.get("finishReason")
    if reason == "MAX_TOKENS":
        raise LLMError(502, "The AI response was cut off before it finished.")
    if reason in ("SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"):
        raise LLMError(502, "The AI service declined to process this document.")
    parts = (first.get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    if not text.strip():
        raise LLMError(502, "The AI service returned an empty answer.")
    return text


def _gemini_client(timeout: float) -> httpx2.Client:
    """HTTP client for the Gemini API. Tests swap it for one on an httpx MockTransport."""
    return httpx2.Client(timeout=timeout)


def _gemini_error_message(r: httpx2.Response) -> str:
    try:
        error = r.json().get("error") or {}
    except ValueError:
        return ""
    reasons = " ".join(str(d.get("reason", "")) for d in error.get("details") or [] if isinstance(d, dict))
    return f"{error.get('status', '')} {reasons} {error.get('message', '')}"


def _complete_gemini(key: str, model: str, timeout: float, system: str, prompt: str, schema: type[BaseModel] | None) -> str:
    """Google Gemini API (AI Studio key). Every caller wants JSON, so the reply is requested as JSON, shaped by `schema`."""
    config: dict = {"maxOutputTokens": MAX_OUTPUT_TOKENS, "responseMimeType": "application/json"}
    if schema is not None:
        config["responseJsonSchema"] = schema.model_json_schema()
    body: dict = {"contents": [{"role": "user", "parts": [{"text": prompt}]}], "generationConfig": config}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    try:
        with _gemini_client(timeout) as client:
            # The key goes in a header so it never appears in a URL or a log line.
            r = client.post(GEMINI_URL.format(model=model), json=body, headers={"x-goog-api-key": key})
    except httpx2.TimeoutException as e:
        raise LLMError(504, "The AI service took too long to respond.") from e
    except httpx2.RequestError as e:
        raise LLMError(502, "Could not reach the AI service.") from e

    if r.status_code >= 400:
        detail = _gemini_error_message(r)
        if r.status_code in (401, 403) or (r.status_code == 400 and ("API_KEY" in detail or "API key" in detail)):
            raise LLMError(503, "LLM key invalid: the AI service rejected LLM_API_KEY.")
        if r.status_code == 404:
            raise LLMError(503, f"The AI model '{model}' is not available for this key. Check LLM_MODEL.")
        if r.status_code == 429:
            raise LLMError(502, "The AI service is rate-limiting requests. Try again in a minute.")
        raise LLMError(502, f"The AI service returned an error ({r.status_code}).")
    try:
        data = r.json()
    except ValueError as e:
        raise LLMError(502, "The AI service returned an unreadable reply.") from e
    return gemini_text(data)


def call_llm_json[T: BaseModel](prompt: str, schema: type[T], *, system: str = "") -> T:
    """Ask the LLM for JSON matching `schema`. Retries once on any failure except missing configuration."""
    last: LLMError | None = None
    for attempt in (1, 2):
        try:
            return parse_llm_json(_complete(system, prompt, schema), schema)
        except LLMError as e:
            if e.status_code == 503:
                raise
            log.warning("LLM attempt %d failed: %s", attempt, e.detail)
            last = e
    assert last is not None
    raise last

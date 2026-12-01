"""The only place the app talks to an LLM (code.md §2). Provider, key and model come from .env."""
import json
import logging
import re

import anthropic
from pydantic import BaseModel, ValidationError

from ..config import get_settings
from .errors import ServiceError

log = logging.getLogger(__name__)

MAX_OUTPUT_TOKENS = 16000
SUPPORTED_PROVIDERS = ("anthropic",)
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


def _complete(system: str, prompt: str) -> str:
    """One raw completion from the configured provider. Raises LLMError on any failure."""
    s = get_settings()
    if not s.llm_api_key or not s.llm_model:
        raise LLMError(503, "AI extraction is not set up: add LLM_API_KEY and LLM_MODEL to .env.")
    if (s.llm_provider or "").lower() not in SUPPORTED_PROVIDERS:
        raise LLMError(503, f"LLM_PROVIDER '{s.llm_provider}' is not supported. Use one of: {', '.join(SUPPORTED_PROVIDERS)}.")

    client = anthropic.Anthropic(api_key=s.llm_api_key, timeout=s.llm_timeout_seconds, max_retries=0)
    try:
        with client.messages.stream(
            model=s.llm_model,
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


def call_llm_json[T: BaseModel](prompt: str, schema: type[T], *, system: str = "") -> T:
    """Ask the LLM for JSON matching `schema`. Retries once on any failure except missing configuration."""
    last: LLMError | None = None
    for attempt in (1, 2):
        try:
            return parse_llm_json(_complete(system, prompt), schema)
        except LLMError as e:
            if e.status_code == 503:
                raise
            log.warning("LLM attempt %d failed: %s", attempt, e.detail)
            last = e
    assert last is not None
    raise last

"""One real call to the configured LLM with a tiny schema. Prints OK or the exact error; never prints the key.

Run from backend/:  .venv/bin/python -m scripts.check_llm
"""
import sys
import time

from pydantic import BaseModel

from app.config import get_settings
from app.services.llm import LLMError, call_llm_json


class Ping(BaseModel):
    ok: bool
    material: str


def main() -> int:
    s = get_settings()
    print(f"Provider: {s.llm_provider or '(not set)'} · model: {s.llm_model or '(not set)'} · key: {'set' if s.llm_api_key else 'missing'}")
    started = time.monotonic()
    try:
        reply = call_llm_json('Return {"ok": true, "material": "fly ash"}.', Ping, system="Reply with JSON only.")
    except LLMError as e:
        print(f"ERROR {e.status_code}: {e.detail}")
        return 1
    print(f"OK in {time.monotonic() - started:.1f} s: {reply.model_dump()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

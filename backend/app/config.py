"""Runtime configuration. All secrets come from environment variables (or backend/.env)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://localhost/symbiomatch_app"
    jwt_secret: str = "change-me-in-production"
    jwt_expiry_hours: int = 24
    cors_origins: str = "http://localhost:3000"

    # LLM normalisation. When no key is set the rule-based normaliser is used instead.
    anthropic_api_key: str | None = None
    llm_model: str = "claude-opus-5-5"

    # Public OSRM demo server by default; point to a self-hosted OSRM for production.
    osrm_base_url: str = "https://router.project-osrm.org"
    osrm_timeout_seconds: float = 8.0

    default_freight_rate: float = 5.0  # ₹ per tonne per km — demonstration assumption
    upload_dir: str = "uploads"


@lru_cache
def get_settings() -> Settings:
    return Settings()
